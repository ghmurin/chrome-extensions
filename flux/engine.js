const jobs = new Map();
let running = false;
const failed = new Map();
const worker = (data) => chrome.runtime.sendMessage({ target: 'worker', ...data });
function emit(j, status, extra = {}) {
  Object.assign(j.view, { status }, extra);
  if (j.job.source)
    worker({ op: 'event', source: j.job.source, event: { ...j.view, token: j.job.token } }).catch(
      () => {},
    );
}
function finish(j) {
  if (!jobs.has(j.job.id)) return;
  discard(j).catch(console.warn);
  jobs.delete(j.job.id);
  if (j.started) running = false;
  pump();
}
async function pump() {
  if (running) return;
  const j = jobs.values().next().value;
  if (!j) return;
  running = j.started = true;
  try {
    let url;
    let failure;
    for (const candidate of j.job.urls) {
      j.abort.signal.throwIfAborted();
      emit(j, 'probing', { percent: 0 });
      try {
        url = await transfer(j, candidate);
        break;
      } catch (e) {
        if (j.abort.signal.aborted || e.name === 'QuotaExceededError') throw e;
        failure = e;
      }
    }
    j.abort.signal.throwIfAborted();
    if (!url) throw failure || Error('无法下载');
    emit(j, 'saving');
    const result = await worker({ op: 'save', job: j.job, url });
    if (!result?.ok) throw Error(result?.error || '无法保存');
    if (j.abort.signal.aborted) await worker({ op: 'stopNative', id: result.id });
  } catch (e) {
    if (!j.abort.signal.aborted) {
      if (failed.size >= 5) failed.delete(failed.keys().next().value);
      failed.set(j.job.id, j.view);
    }
    emit(j, j.abort.signal.aborted ? 'cancelled' : 'error', { error: e.message });
    finish(j);
  }
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (m.target !== 'engine') return;
  if (m.op === 'start') {
    const job = m.job;
    const j = { job, abort: new AbortController(), view: { id: job.id, filename: job.filename } };
    jobs.set(job.id, j);
    emit(j, 'queued');
    reply({ ok: true, id: job.id });
    pump();
  } else if (m.op === 'list') {
    reply([...jobs.values()].map((j) => j.view).concat([...failed.values()]));
  } else {
    const j = m.id
      ? jobs.get(m.id)
      : [...jobs.values()].find((x) => x.job.token === m.token && x.job.source === m.source);
    if (m.op === 'dismiss') failed.delete(m.id);
    if (j && m.op === 'pause' && j.view.status === 'downloading') {
      j.resume = new Promise((resolve) => {
        j.unpause = resolve;
      });
      emit(j, 'paused');
    }
    if (j && m.op === 'resume' && j.resume) {
      j.unpause();
      j.resume = null;
      emit(j, 'downloading');
    }
    if (j && m.op === 'cancel') {
      j.unpause?.();
      j.abort.abort();
      if (!j.started) {
        emit(j, 'cancelled');
        finish(j);
      }
    }
    if (j && m.op === 'release') finish(j);
    reply({ ok: !!j });
  }
});
