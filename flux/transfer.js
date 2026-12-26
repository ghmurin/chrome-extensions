// Temporary files live in the extension's private filesystem. Chrome copies
// the completed File to Downloads before we delete the temporary entry.
const MiB = 1024 * 1024;
const spool = (async () => {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle('flux-v1', { create: true });
  for await (const name of dir.keys()) {
    if (/^[a-f0-9-]{36}\.part$/.test(name)) await dir.removeEntry(name).catch(() => {});
  }
  return dir;
})();
async function discard(j) {
  if (j.output && !j.committed) await removePlaceholder(j.output).catch(() => {});
  if (j.blob) URL.revokeObjectURL(j.blob);
  if (j.temp) await (await spool).removeEntry(j.temp).catch(() => {});
}

async function openStream(url, signal, headers = {}) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 30000);
  const r = await fetch(url, {
    headers,
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.any([signal, timeout.signal]),
  }).finally(() => clearTimeout(timer));
  if (r.status === 416 && headers.Range === 'bytes=0-0') {
    await r.body?.cancel();
    return openStream(url, signal);
  }
  if (!r.ok || /text\/html|application\/json/i.test(r.headers.get('Content-Type') || '')) {
    await r.body?.cancel();
    throw Error('资源不可用 · HTTP ' + r.status);
  }
  return r;
}

function byteRange(r) {
  const cr = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('Content-Range'));
  if (r.status !== 206 || !cr || (r.headers.get('Content-Encoding') || 'identity') !== 'identity')
    return null;
  return { start: +cr[1], end: +cr[2], total: +cr[3] };
}

async function transfer(j, url) {
  const attempt = new AbortController();
  const signal = AbortSignal.any([j.abort.signal, attempt.signal]);
  let writer;
  try {
    const probe = await openStream(url, signal, { Range: 'bytes=0-0' });
    const info = byteRange(probe);
    const validator = rangeValidator((k) => probe.headers.get(k));
    const parallel = info && info.start === 0 && info.end === 0 && info.total >= MiB && !!validator;
    const original = j.job.original;
    if (
      original &&
      (!parallel || info.total !== original.size || validator !== original.tag || probe.url !== url)
    ) {
      await probe.body?.cancel();
      throw Error('服务器不支持同版本分片');
    }
    let whole;
    if (probe.status === 200) whole = probe;
    else {
      await probe.body?.cancel();
      if (!parallel) whole = await openStream(url, signal);
    }
    if (whole && whole.status !== 200) throw Error('未取得完整响应');
    const total = parallel
      ? info.total
      : whole.headers.has('Content-Encoding')
        ? 0
        : Number(whole.headers.get('Content-Length')) || 0;
    const threads = parallel ? Math.min(j.job.threads, Math.ceil(total / (512 * 1024))) : 1;
    const partSize = parallel ? Math.min(8 * MiB, Math.ceil(total / threads)) : 0;
    let handle;
    if (j.dir) {
      j.output ||= await newOutput(j.dir, j.job.filename);
      handle = j.output.handle;
      j.view.filename = j.output.name;
      writer = await handle.createWritable({ mode: 'exclusive' });
      const file = await handle.getFile();
      if (file.size || file.lastModified !== j.output.modified) throw Error('目标文件已被修改');
    } else {
      j.temp = j.job.id + '.part';
      handle = await (await spool).getFileHandle(j.temp, { create: true });
      writer = await handle.createWritable();
    }
    const t = performance.now();
    let last = 0,
      downloaded = 0,
      next = 0;
    function progress(force = false) {
      const now = performance.now();
      if (j.resume || (!force && now - last < 300)) return;
      last = now;
      const speedBps = (downloaded * 1000) / Math.max(1, now - t);
      emit(j, 'downloading', {
        downloaded,
        total,
        threads,
        speedBps,
        etaSec: total && speedBps ? (total - downloaded) / speedBps : 0,
        percent: total ? Math.floor((downloaded * 100) / total) : 0,
      });
    }
    progress(true);
    // Each lane awaits its positioned write before reading the next chunk.
    async function copy(r, start, expected) {
      const reader = r.body.getReader({ mode: 'byob' });
      // Read into the same 128 KiB backing store on every iteration.
      let buffer = new ArrayBuffer(128 * 1024);
      let n = 0;
      try {
        while (true) {
          signal.throwIfAborted();
          if (j.resume) await j.resume;
          signal.throwIfAborted();
          const timer = setTimeout(() => attempt.abort(Error('读取超时')), 60000);
          const { done, value } = await reader
            .read(new Uint8Array(buffer))
            .finally(() => clearTimeout(timer));
          if (done) break;
          if (expected && n + value.length > expected) throw Error('响应过长');
          await writer.write({ type: 'write', position: start + n, data: value });
          buffer = value.buffer;
          n += value.length;
          downloaded += value.length;
          progress();
        }
        if (expected && n !== expected) throw Error('响应长度不符');
      } catch (e) {
        downloaded -= n;
        await reader.cancel().catch(() => {});
        throw e;
      }
    }
    async function lane() {
      while (next < total) {
        const start = next;
        next += partSize;
        const end = Math.min(total, next) - 1;
        for (let n = 0; ; n++) {
          signal.throwIfAborted();
          try {
            const r = await openStream(url, signal, {
              Range: 'bytes=' + start + '-' + end,
              'If-Range': validator,
            });
            const cr = byteRange(r);
            if (
              !cr ||
              cr.start !== start ||
              cr.end !== end ||
              cr.total !== total ||
              rangeValidator((k) => r.headers.get(k)) !== validator
            ) {
              await r.body?.cancel();
              throw Error('分片位置或版本不符');
            }
            await copy(r, start, end - start + 1);
            break;
          } catch (e) {
            if (signal.aborted || n === 2 || e.name === 'QuotaExceededError') throw e;
            await new Promise((resolve) => setTimeout(resolve, 250 * (n + 1)));
          }
        }
      }
    }
    if (parallel) await Promise.all(Array.from({ length: threads }, lane));
    else await copy(whole, 0, total);
    signal.throwIfAborted();
    if (!downloaded || (total && downloaded !== total)) throw Error('文件长度不符');
    if (original && !(await worker({ op: 'verify', id: original.id }))?.ok)
      throw Error('原下载状态已变化');
    signal.throwIfAborted();
    if (j.dir) {
      j.committing = true;
      emit(j, 'committing', { percent: 100, downloaded, total: downloaded });
    }
    await writer.close();
    j.committed = true;
    writer = null;
    const file = await handle.getFile();
    if (file.size !== downloaded) throw Error('磁盘文件长度不符');
    if (j.dir) return { direct: true, total: file.size };
    progress(true);
    // A typed slice references the same disk file. An untyped .part URL
    // lets Chrome sniff text and silently change the requested extension.
    const types = {
      mp4: 'video/mp4',
      m4a: 'audio/mp4',
      mp3: 'audio/mpeg',
      webm: 'video/webm',
      mov: 'video/quicktime',
      zip: 'application/zip',
      pdf: 'application/pdf',
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };
    const type = types[j.job.filename?.split('.').pop().toLowerCase()] || 'application/octet-stream';
    j.blob = URL.createObjectURL(file.slice(0, file.size, type));
    return j.blob;
  } finally {
    attempt.abort();
    if (writer) await writer.abort().catch(() => {});
  }
}
