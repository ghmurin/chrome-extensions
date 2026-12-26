// Observe only potential navigations/downloads. Never change the page or
// replay a request unless its original GET and strong validator are known.
const responses = new Map();
const claiming = new Set();
const native = chrome.downloads;
const automaticKey = (id) => 'automatic:' + id;
const supported =
  /\.(zip|7z|rar|tar|gz|bz2|xz|zst|tgz|iso|dmg|mp4|webm|mov|mkv|avi|m4v|mp3|m4a|flac|wav|ogg|aac|pdf|epub|jpg|jpeg|png|webp|gif|avif|tif|tiff|csv|docx|xlsx|pptx|odt|ods|odp|safetensors|gguf|onnx)$/i;

function excluded(raw, domains) {
  if (!raw) return false;
  const host = new URL(raw).hostname.toLowerCase();
  return domains.some((d) => host === d || host.endsWith('.' + d));
}

chrome.webRequest.onHeadersReceived.addListener(
  (d) => {
    if (d.tabId < 0 || d.incognito) return;
    responses.delete(d.url);
    if (d.method !== 'GET' || d.statusCode !== 200) return;
    const get = (name) => d.responseHeaders?.find((h) => h.name.toLowerCase() === name)?.value;
    const size = Number(get('content-length'));
    const tag = rangeValidator(get);
    if (
      !Number.isSafeInteger(size) ||
      size < 1048576 ||
      !tag ||
      (get('content-encoding') || 'identity') !== 'identity' ||
      /text\/html|application\/(json|xhtml)/i.test(get('content-type') || '')
    )
      return;
    if (responses.size >= 128) responses.delete(responses.keys().next().value);
    const evidence = { size, tag };
    responses.set(d.url, evidence);
    const key = d.url;
    setTimeout(() => {
      if (responses.get(key) === evidence) responses.delete(key);
    }, 30000);
  },
  { urls: ['https://*/*', 'http://*/*'], types: ['main_frame', 'sub_frame', 'other'] },
  ['responseHeaders'],
);

async function original(id) {
  const [item] = await native.search({ id });
  return item?.state === 'in_progress' && item.paused && item.danger === 'safe' && item;
}
async function releaseOriginal(id, outcome) {
  const key = automaticKey(id);
  if (!(await session.get(key))[key]) return;
  if (await original(id)) {
    if (outcome === 'resume') await native.resume(id);
    else await native.cancel(id);
  }
  await session.remove(key);
}
async function consider(id) {
  if (claiming.has(id)) return;
  claiming.add(id);
  let reserved = false;
  try {
    const [item] = await native.search({ id });
    if (
      !item?.filename ||
      item.state !== 'in_progress' ||
      item.paused ||
      item.incognito ||
      item.byExtensionId ||
      item.danger !== 'safe' ||
      !validLink(item.finalUrl, false)
    )
      return;
    const filename = item.filename.split(/[\\/]/).pop();
    const url = item.finalUrl;
    const evidence = responses.get(url);
    if (
      !evidence ||
      !supported.test(filename) ||
      /^[.]/.test(filename) ||
      /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(filename) ||
      (item.totalBytes > 0 && item.totalBytes !== evidence.size)
    )
      return;
    const {
      auto = true,
      skipUntil = 0,
      excludedSites = [],
      threads = 8,
    } = await chrome.storage.local.get(['auto', 'skipUntil', 'excludedSites', 'threads']);
    if (
      !auto ||
      skipUntil > Date.now() ||
      [url, item.url, item.referrer].some((u) => excluded(u, excludedSites))
    )
      return;
    const folder = await directorySetting();
    if (!folder || (await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') return;
    if ((await session.get(automaticKey(id)))[automaticKey(id)]) return;
    const [latest] = await native.search({ id });
    if (!latest || latest.paused || latest.state !== 'in_progress' || latest.danger !== 'safe') return;
    responses.delete(url);
    await session.set({ [automaticKey(id)]: true });
    reserved = true;
    await native.pause(id);
    if (!(await original(id))) throw Error('原任务已变化');
    const result = await submit({ urls: [url], filename, threads, original: { id, ...evidence } });
    if (!result?.ok) throw Error('未能接管');
  } catch (e) {
    if (reserved) await releaseOriginal(id, 'resume').catch(console.warn);
  } finally {
    claiming.delete(id);
  }
}
native.onCreated.addListener((d) => {
  if (!d.byExtensionId && !d.incognito && d.filename) consider(d.id);
});
native.onChanged.addListener((d) => {
  if (d.filename?.current) consider(d.id);
  if (d.paused?.current === false || d.state?.current) {
    const key = automaticKey(d.id);
    session.get(key).then(async (data) => {
      if (!data[key] || (await original(d.id))) return;
      await session.remove(key);
      await engine('detach', { nativeId: d.id }).catch(() => {});
    });
  }
});

// Keep the toolbar badge in sync with original downloads held by Flux.
async function updateBadge() {
  const count = Object.keys(await session.get(null)).filter((k) => k.startsWith('automatic:')).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#066e67' });
  await chrome.action.setBadgeText({ text: count ? String(count) : '' });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && Object.keys(changes).some((k) => k.startsWith('automatic:'))) updateBadge();
});
