// DouyinBoost Offscreen Engine:
// 1. MP4 moov/tkhd/mdhd/stsd metadata probe (adaptive 256KB -> 1MB Range reads)
// 2. Original file (/aweme/v1/play/) probe & smart recommendation
// 3. Multi-threaded HTTP Range chunked downloader (4 / 8 / 16 threads)

const RANGE_TIERS = [262144, 1048576]; // 256 KB, then 1 MB
const CODEC_MAP = {
  avc1: 'H.264',
  avc3: 'H.264',
  hvc1: 'H.265',
  hev1: 'H.265',
  av01: 'AV1',
};

const activeJobs = new Map(); // jobId -> { abort: AbortController, tabId }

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
        if (!res.ok && res.status !== 206) continue;
        const buf = new Uint8Array(await res.arrayBuffer());
        const metadata = parseMp4Bytes(buf.subarray(0, maxBytes));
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

      const meta = await mp4Metadata(head.url);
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
          urls: [head.url],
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

function emitProgress(tabId, event) {
  chrome.runtime.sendMessage({ type: 'OFFSCREEN_DL_EVENT', tabId, event }).catch(() => {});
}

async function fetchChunkWithRetry(url, start, end, signal, maxRetries = 4) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    try {
      const res = await fetch(url, {
        headers: { Range: `bytes=${start}-${end}` },
        credentials: 'include',
        signal,
      });
      if (res.status !== 206 && res.status !== 200) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      const expected = end - start + 1;
      if (res.status === 200 && buf.byteLength > expected) {
        return buf.subarray(start, end + 1);
      }
      return buf;
    } catch (err) {
      lastErr = err;
      if (signal.aborted) throw err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error('Chunk download failed');
}

async function runMultiThreadDownload({ jobId, tabId, url, fallbackUrls = [], filename, threads = 8, mimeType = 'video/mp4' }) {
  const abort = new AbortController();
  activeJobs.set(jobId, { abort, tabId });

  try {
    emitProgress(tabId, { jobId, status: 'probing', percent: 0, speedBps: 0, downloaded: 0, total: 0, threads });

    const candidates = [url, ...fallbackUrls].filter(Boolean);
    let chosenUrl = url;
    let head = null;
    for (const cand of candidates) {
      const h = await probeRangeHead(cand);
      if (h.ok || h.status === 206 || h.status === 200) {
        head = h;
        chosenUrl = h.url || cand;
        break;
      }
    }

    const total = head?.size_bytes || 0;
    const supportsRange = Boolean(head?.supportsRange);

    // Fallback to direct Chrome download if server doesn't support Range or file is tiny (< 1 MB)
    if (!supportsRange || total < 1024 * 1024) {
      emitProgress(tabId, { jobId, status: 'saving', percent: 99, speedBps: 0, downloaded: total, total, threads: 1 });
      const res = await chrome.runtime.sendMessage({
        type: 'SAVE_DIRECT_URL',
        url: chosenUrl,
        filename,
      });
      if (!res?.ok) throw new Error(res?.error || 'Direct download failed');
      emitProgress(tabId, { jobId, status: 'done', percent: 100, speedBps: 0, downloaded: total, total, threads: 1, filename });
      return;
    }

    const workerCount = Math.max(1, Math.min(16, Number(threads) || 8));
    // Dynamic chunk sizing: ~1.5-3MB per chunk, at least workerCount * 2 chunks for load balancing
    const chunkSize = Math.max(512 * 1024, Math.min(3 * 1024 * 1024, Math.ceil(total / (workerCount * 3))));
    const ranges = [];
    for (let start = 0; start < total; start += chunkSize) {
      const end = Math.min(total - 1, start + chunkSize - 1);
      ranges.push({ index: ranges.length, start, end });
    }

    const chunks = new Array(ranges.length);
    let nextIdx = 0;
    let downloaded = 0;
    const startedAt = performance.now();
    let lastReportAt = startedAt;
    let lastReportBytes = 0;
    let smoothSpeed = 0;

    const progressTimer = setInterval(() => {
      if (abort.signal.aborted) return;
      const now = performance.now();
      const dt = Math.max(0.1, (now - lastReportAt) / 1000);
      const instSpeed = (downloaded - lastReportBytes) / dt;
      smoothSpeed = smoothSpeed > 0 ? smoothSpeed * 0.6 + instSpeed * 0.4 : instSpeed;
      lastReportAt = now;
      lastReportBytes = downloaded;
      const percent = Math.min(99, Math.round((downloaded / total) * 100));
      const etaSec = smoothSpeed > 0 ? Math.max(0, (total - downloaded) / smoothSpeed) : 0;
      emitProgress(tabId, {
        jobId,
        status: 'downloading',
        percent,
        speedBps: Math.round(smoothSpeed),
        downloaded,
        total,
        etaSec: Math.round(etaSec),
        threads: workerCount,
      });
    }, 200);

    async function worker() {
      while (true) {
        if (abort.signal.aborted) return;
        const myIdx = nextIdx++;
        if (myIdx >= ranges.length) return;
        const r = ranges[myIdx];
        const data = await fetchChunkWithRetry(chosenUrl, r.start, r.end, abort.signal);
        chunks[r.index] = data;
        downloaded += data.byteLength;
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(workerCount, ranges.length) }, () => worker()));
    } finally {
      clearInterval(progressTimer);
    }

    if (abort.signal.aborted) {
      emitProgress(tabId, { jobId, status: 'cancelled' });
      return;
    }

    const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
    const avgSpeed = Math.round(total / elapsedSec);

    emitProgress(tabId, {
      jobId,
      status: 'saving',
      percent: 99,
      speedBps: avgSpeed,
      downloaded: total,
      total,
      threads: workerCount,
    });

    const blob = new Blob(chunks, { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);

    const saveRes = await chrome.runtime.sendMessage({
      type: 'SAVE_BLOB_URL',
      blobUrl,
      filename,
    });

    if (!saveRes?.ok) {
      URL.revokeObjectURL(blobUrl);
      throw new Error(saveRes?.error || 'Failed to save file');
    }

    emitProgress(tabId, {
      jobId,
      status: 'done',
      percent: 100,
      speedBps: avgSpeed,
      downloaded: total,
      total,
      threads: workerCount,
      filename,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || abort.signal.aborted) {
      emitProgress(tabId, { jobId, status: 'cancelled' });
    } else {
      emitProgress(tabId, { jobId, status: 'error', error: err?.message || String(err) });
    }
  } finally {
    activeJobs.delete(jobId);
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;

  if (msg.type === 'PROBE_AWEME') {
    probeAweme(msg.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg.type === 'START_DOWNLOAD') {
    runMultiThreadDownload(msg.payload);
    sendResponse({ ok: true, jobId: msg.payload.jobId });
    return;
  }

  if (msg.type === 'CANCEL_DOWNLOAD') {
    const job = activeJobs.get(msg.payload?.jobId);
    if (job) {
      job.abort.abort();
      activeJobs.delete(msg.payload.jobId);
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === 'REVOKE_BLOB_URL') {
    if (msg.blobUrl) {
      try {
        URL.revokeObjectURL(msg.blobUrl);
      } catch {
        // ignore
      }
    }
    sendResponse({ ok: true });
  }
});
