const RANGE_TIERS = [262144, 1048576]; // 256 KB, then 1 MB
const CODEC_MAP = {
  avc1: 'H.264',
  avc3: 'H.264',
  hvc1: 'H.265',
  hev1: 'H.265',
  av01: 'AV1',
};



function readAscii(bytes, start, len) {
  let s = '';
  for (let i = 0; i < len && start + i < bytes.length; i++) {
    s += String.fromCharCode(bytes[start + i]);
  }
  return s;
}

function readU64BE(view, offset) {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 0x100000000 + lo;
}

function* iterateBoxes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 8 <= bytes.byteLength) {
    let size = view.getUint32(offset, false);
    const kind = readAscii(bytes, offset + 4, 4);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > bytes.byteLength) return;
      size = readU64BE(view, offset + 8);
      header = 16;
    } else if (size === 0) {
      size = bytes.byteLength - offset;
    }
    if (size < header || offset + size > bytes.byteLength) return;
    yield { kind, body: bytes.subarray(offset + header, offset + size) };
    offset += size;
  }
}

function* walkTrack(bytes) {
  for (const box of iterateBoxes(bytes)) {
    yield box;
    if (box.kind === 'mdia' || box.kind === 'minf' || box.kind === 'stbl') {
      yield* walkTrack(box.body);
    }
  }
}

function inspectMoov(moovBytes) {
  for (const { kind, body: trackBody } of iterateBoxes(moovBytes)) {
    if (kind !== 'trak') continue;
    const metadata = {};
    for (const { kind: atom, body } of walkTrack(trackBody)) {
      const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
      if (atom === 'tkhd' && body.byteLength >= 8) {
        metadata.width = view.getUint32(body.byteLength - 8, false) >>> 16;
        metadata.height = view.getUint32(body.byteLength - 4, false) >>> 16;
      } else if (atom === 'mdhd' && body.byteLength >= 24) {
        const v1 = body[0] === 1;
        const pos = v1 ? 20 : 12;
        const scale = view.getUint32(pos, false);
        const duration = v1 ? readU64BE(view, pos + 4) : view.getUint32(pos + 4, false);
        if (scale > 0) {
          metadata.duration_seconds = duration / scale;
        }
      } else if (atom === 'stsd' && body.byteLength >= 16) {
        const raw = readAscii(body, 12, 4);
        metadata.codec = CODEC_MAP[raw] || raw;
      }
    }
    if (metadata.width && metadata.height) {
      metadata.quality = `${Math.min(metadata.width, metadata.height)}p`;
      return metadata;
    }
  }
  return {};
}

function indexOfMoov(bytes, start) {
  for (let i = start; i <= bytes.byteLength - 4; i++) {
    if (bytes[i] === 0x6d && bytes[i + 1] === 0x6f && bytes[i + 2] === 0x6f && bytes[i + 3] === 0x76) {
      return i;
    }
  }
  return -1;
}

function parseMp4Bytes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let start = 4;
  while (start < bytes.byteLength) {
    const idx = indexOfMoov(bytes, start);
    if (idx < 4) break;
    const size = view.getUint32(idx - 4, false);
    if (size >= 8 && size <= bytes.byteLength - (idx - 4)) {
      const metadata = inspectMoov(bytes.subarray(idx + 4, idx - 4 + size));
      if (metadata.width && metadata.height) {
        return metadata;
      }
    }
    start = idx + 4;
  }
  return {};
}

async function mp4Metadata(url) {
  for (const maxBytes of RANGE_TIERS) {
    for (const range of [`bytes=0-${maxBytes - 1}`, `bytes=-${maxBytes}`]) {
      try {
        const res = await fetch(url, {
          headers: { Range: range },
          credentials: 'include',
          signal: AbortSignal.timeout(10000),
        });
        if (res.status !== 206 || Number(res.headers.get('content-length')) > maxBytes) {
          await res.body?.cancel();
          continue;
        }
        const reader = res.body.getReader();
        const buf = new Uint8Array(maxBytes);
        let position = 0;
        try {
          while (position < maxBytes) {
            const { value, done } = await reader.read();
            if (done) break;
            const part = value.subarray(0, maxBytes - position);
            buf.set(part, position);
            position += part.length;
          }
        } finally { await reader.cancel().catch(() => {}); }
        const metadata = parseMp4Bytes(buf.subarray(0, position));
        if (metadata.width && metadata.height) {
          return metadata;
        }
      } catch {
        continue;
      }
    }
  }
  return {};
}

function parseContentSize(res) {
  const cr = res.headers.get('content-range') || '';
  if (cr.includes('/')) {
    const total = Number(cr.split('/').pop());
    if (Number.isFinite(total) && total > 0) return total;
  }
  const cl = Number(res.headers.get('content-length') || '0');
  return Number.isFinite(cl) && cl > 0 ? cl : 0;
}

function buildOriginalUrl(uri, improve) {
  const params = new URLSearchParams({
    video_id: String(uri),
    ratio: 'default',
    line: '0',
    is_play_url: '1',
    watermark: '0',
    source: 'PackSourceEnum_PUBLISH',
  });
  if (improve) params.set('improve_bitrate', '1');
  return `https://www.douyin.com/aweme/v1/play/?${params.toString()}`;
}

async function probeRangeHead(url) {
  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      credentials: 'include',
      signal: AbortSignal.timeout(10000),
    });
    const contentType = res.headers.get('content-type') || '';
    const sizeBytes = parseContentSize(res);
    const finalUrl = res.url || url;
    const status = res.status;
    await res.body?.cancel().catch(() => {});
    return {
      ok: (status === 200 || status === 206) && (contentType.startsWith('video/') || contentType.includes('octet-stream')),
      status,
      url: finalUrl,
      contentType,
      size_bytes: sizeBytes,
      supportsRange: status === 206,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Probe failed' };
  }
}

function recommendTrack(highest, original) {
  if (!original?.available || !original?.track) return 'highest';
  if (!highest) return 'original';
  const o = original.track;
  const hSize = Number(highest.size_bytes || 0);
  const oSize = Number(o.size_bytes || 0);
  // Default to the largest video file when sizes are known
  if (oSize > 0 && hSize > 0) {
    return oSize >= hSize ? 'original' : 'highest';
  }
  const hPx = (highest.width || 0) * (highest.height || 0);
  const oPx = (o.width || 0) * (o.height || 0);
  if (oPx > 0 && hPx > 0) {
    return oPx >= hPx ? 'original' : 'highest';
  }
  return oSize > hSize ? 'original' : 'highest';
}

async function probeAweme(aweme) {
  const tracks = Array.isArray(aweme?.tracks) ? aweme.tracks : [];
  const highest = tracks.length ? { ...tracks[0] } : null;

  // Verify highest track size if missing
  if (highest?.urls?.length && !highest.size_bytes) {
    const head = await probeRangeHead(highest.urls[0]);
    if (head.ok && head.size_bytes) {
      highest.size_bytes = head.size_bytes;
    }
  }

  let original = { available: false, message: '无原片候选' };

  if (aweme?.uri && !aweme?.is_paid) {
    for (const improve of [true, false]) {
      const candidateUrl = buildOriginalUrl(aweme.uri, improve);
      const head = await probeRangeHead(candidateUrl);
      if (!head.ok) continue;

      const meta = isMediaUrl(head.url) ? await mp4Metadata(head.url) : {};
      const duration = meta.duration_seconds || 0;
      const estBitrate = duration > 0 && head.size_bytes > 0 ? Math.round((head.size_bytes * 8) / duration) : 0;

      original = {
        available: true,
        track: {
          label: improve ? '原片探测 (高码率)' : '原片探测',
          width: meta.width || highest?.width || 0,
          height: meta.height || highest?.height || 0,
          quality: meta.quality || highest?.quality || '原片',
          codec: meta.codec || '未知',
          bitrate: estBitrate,
          duration_seconds: duration,
          size_bytes: head.size_bytes || 0,
          // CDN hosts rotate and signed redirects expire. Keep the exact
          // Douyin endpoint that resolved this candidate as a second route.
          urls: [...new Set([head.url, candidateUrl].filter(isMediaUrl))],
          probed: Boolean(meta.width && meta.height),
        },
      };
      break;
    }
  } else if (aweme?.is_paid) {
    original = { available: false, message: '付费内容跳过原片探测' };
  }

  const recommended = recommendTrack(highest, original);
  return {
    ok: true,
    highest,
    original,
    recommended,
  };
}
