importScripts('media-url.js');
const session = chrome.storage.session;
const defaultSource = 'lmlmpbncgphaljodocidmeclgfkmjolh';
// Restrict the media referrer to this extension's own requests.
const mediaRule = chrome.declarativeNetRequest
  .updateSessionRules({
    removeRuleIds: [1],
    addRules: [
      {
        id: 1,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [{ header: 'Referer', operation: 'set', value: 'https://www.douyin.com/' }],
        },
        condition: {
          initiatorDomains: [chrome.runtime.id],
          requestDomains: chrome.runtime
            .getManifest()
            .host_permissions.filter((pattern) => pattern.startsWith('https://*.')).map((pattern) => pattern.slice(10, -2)),
          resourceTypes: ['xmlhttprequest', 'other', 'media', 'image'],
        },
      },
    ],
  })
  .catch(console.warn);
let opening;
async function ensureEngine() {
  if (!opening)
    opening = (async () => {
      if (!(await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) {
        await chrome.offscreen.createDocument({
          url: 'engine.html',
          reasons: ['BLOBS'],
          justification: '将网络流分段写入私有文件系统，再通过文件 URL 保存',
        });
      }
    })().finally(() => {
      opening = null;
    });
  await opening;
}
const engine = (op, data = {}) => chrome.runtime.sendMessage({ target: 'engine', op, ...data });
const send = (source, event) =>
  source &&
  chrome.runtime
    .sendMessage(source, {
      type: 'FLUX_EVENT',
      event,
    })
    .catch(() => {});
function validLink(url, media) {
  if (media) return isMediaUrl(url);
  try {
    const u = new URL(url);
    return !u.username && !u.password && ['http:', 'https:'].includes(u.protocol);
  } catch {
    return false;
  }
}

async function submit(task, source) {
  if (
    !Array.isArray(task.urls) ||
    !task.urls.length ||
    task.urls.length > 20 ||
    !task.urls.every((url) => validLink(url, source))
  )
    throw Error('地址不受支持');
  if (source && !/^[^\\/:*?"<>|\x00-\x1f]{1,180}\.(mp4|mp3|m4a|webp)$/i.test(task.filename))
    throw Error('媒体文件名无效');
  const job = {
    id: crypto.randomUUID(),
    original: task.original,
    resourceId: typeof task.resourceId === 'string' ? task.resourceId.slice(0,100) : '',
    source,
    token: task.token,
    urls: task.urls,
    filename: task.filename,
    threads: [4, 8, 16].includes(task.threads) ? task.threads : 4,
  };
  if (source) await mediaRule;
  if (task.native) return save(job, job.urls[0]);
  await ensureEngine();
  return engine('start', { job });
}

async function save(job, url) {
  const id = await chrome.downloads.download({
    url,
    filename: job.filename,
    conflictAction: 'uniquify',
  });
  const key = 'download:' + id;
  await session.set({
    [key]: { source: job.source, token: job.token, id: job.id, blob: url.startsWith('blob:') },
  });
  await check(id);
  return { ok: true, id };
}

const checking = new Map();
function check(id) {
  // Serialize onChanged with the initial check, including very fast saves.
  const run = (checking.get(id) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const key = 'download:' + id;
      const job = (await session.get(key))[key];
      if (!job) return;
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === 'in_progress') return;
      await session.remove(key);
      if (job.blob) await engine('release', { id: job.id, complete: item?.state==='complete' }).catch(() => {});
      const status =
        item?.state === 'complete' ? 'done' : item?.error === 'USER_CANCELED' ? 'cancelled' : 'error';
      await send(job.source, {
        token: job.token,
        status,
        total: item?.bytesReceived,
        error: item?.error,
      });
    })
    .finally(() => {
      if (checking.get(id) === run) checking.delete(id);
    });
  checking.set(id, run);
  return run;
}
chrome.downloads.onChanged.addListener((d) => {
  if (d.state) check(d.id);
});
chrome.downloads.onErased.addListener(check);

async function cancel(token, source) {
  const entry = Object.entries(await session.get(null)).find(
    ([k, v]) => k.startsWith('download:') && v.source === source && v.token === token,
  );
  if (entry) await chrome.downloads.cancel(Number(entry[0].split(':')[1]));
  else await engine('cancel', { token, source });
  return { ok: true };
}
async function external(m, sender) {
  const { trusted = defaultSource } = await chrome.storage.local.get('trusted');
  if (!sender.id || sender.id !== trusted || sender.tab) throw Error('请在流汐中核对来源扩展 ID');
  if (m.type === 'FLUX_PING') {
    const folder = await directorySetting();
    const needsGrant = folder && (await folder.queryPermission({mode:'readwrite'})) !== 'granted';
    return {ok:true, version:1, needsGrant:!!needsGrant};
  }
  if (!/^[a-f0-9-]{36}$/.test(m.token)) throw Error('任务标识无效');
  if (m.type === 'FLUX_START') {
    const { threads } = await chrome.storage.local.get({ threads: 8 });
    return submit({ ...m, threads, original: undefined }, sender.id);
  }
  if (m.type === 'FLUX_CANCEL') return cancel(m.token, sender.id);
  throw Error('不支持的操作');
}
const fail = (err) => ({ ok: false, error: err.message });
chrome.runtime.onMessageExternal.addListener((m, s, reply) => {
  external(m, s).then(reply, (e) => reply(fail(e)));
  return true;
});

async function internal(m, s) {
  if (s.url === chrome.runtime.getURL('engine.html')) {
    if (m.op === 'verify') return { ok: !!(await original(m.id)) };
    if (m.op === 'releaseOriginal') {
      await releaseOriginal(m.id, m.outcome);
      return { ok: true };
    }
    if (m.op === 'stopNative') return chrome.downloads.cancel(m.id);
    if (m.op === 'save') return save(m.job, m.url);
    if (m.op === 'event') return send(m.source, m.event);
  }
  if (s.url === chrome.runtime.getURL('popup.html')) {
    if (m.op === 'submit') {
      const filename = safeName(new URL(m.urls[0]));
      return submit({ urls: m.urls, filename, native: !filename || m.native });
    }
    if (m.op === 'list') return engine('list').catch(() => []);
    if (['pause', 'resume', 'cancel', 'dismiss'].includes(m.op)) return engine(m.op, { id: m.id });
    if (m.op === 'source') return (await chrome.storage.local.get('trusted')).trusted || defaultSource;
  }
  throw Error('未知操作');
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (m.target !== 'worker') return;
  internal(m, s).then(reply, (e) => reply(fail(e)));
  return true;
});
chrome.runtime.onInstalled.addListener(() =>
  chrome.contextMenus.create({
    id: 'flux',
    contexts: ['link'],
    title: '用流汐下载链接',
    targetUrlPatterns: ['http://*/*', 'https://*/*'],
  }),
);
chrome.contextMenus.onClicked.addListener(async ({ menuItemId, linkUrl }) => {
  if (menuItemId !== 'flux') return;
  const u = new URL(linkUrl);
  const allowed = await chrome.permissions.contains({
    origins: [u.protocol + '//' + u.hostname + '/*'],
  });
  await submit({ urls: [linkUrl], native: !allowed || !safeName(u), filename: safeName(u) });
});
function safeName(u) {
  const name = u.pathname.split('/').pop();
  return /^[\w.-]{1,120}\.(mp4|m4a|mp3|webm|mov|zip|pdf|jpg|png|webp)$/i.test(name) &&
    !name.startsWith('.')
    ? name
    : undefined;
}

importScripts('directory.js', 'validator.js', 'auto.js');
