importScripts('probe.js');
const DEFAULT_CONFIG = {
  maxQuality: true, // 强制最高画质 & 最高码率 & 128k 音轨
  blockPcdn: true, // 屏蔽 PCDN 调度 (vc-gate-edge.ndcpp.com + openPCDN=false)
  boostPreload: true, // 激进预加载与大缓存窗口 (20s/60s)
  filterLiveAds: true, // 推荐流剔除直播间与广告卡片
  blockJunk: true, // 拦截 AppLog / Slardar 埋点与小游戏预载
  srMode: 'vivid', // 'vivid' (极锐通透) | 'cinema' (自然超清) | 'anime' (动漫游戏) | 'off'
  srStrength: 0.78, // 超分锐化强度 0.2 ~ 1.2
  splitCompare: false, // 左右分屏对比 (Alt+S)
};

const tabStats = new Map();
async function syncRulesets(cfg) {
  const enableRulesetIds = [];
  const disableRulesetIds = [];
  (cfg.blockPcdn ? enableRulesetIds : disableRulesetIds).push('block_pcdn');
  (cfg.blockJunk ? enableRulesetIds : disableRulesetIds).push('block_junk');
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds,
      disableRulesetIds,
    });
  } catch {
    // ignore unchanged state
  }
}

// Ensure probe requests to Douyin/ByteDance CDNs carry Referer: https://www.douyin.com/
async function ensureRefererRule() {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [9001],
      addRules: [
        {
          id: 9001,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'Referer', operation: 'set', value: 'https://www.douyin.com/' }],
          },
          condition: {
            initiatorDomains: [chrome.runtime.id],
            requestDomains: [
              'douyin.com',
              'douyinvod.com',
              'byteimg.com',
              'zjcdn.com',
              'pstatp.com',
              'snssdk.com',
              'amemv.com',
              'toutiaovod.com',
            ],
            resourceTypes: ['xmlhttprequest', 'other', 'media', 'image'],
          },
        },
      ],
    });
  } catch {
    // ignore
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const res = await chrome.storage.local.get('config');
  const merged = { ...DEFAULT_CONFIG, ...(res.config || {}) };
  await chrome.storage.local.set({ config: merged });
  await syncRulesets(merged);
  await ensureRefererRule();
});

chrome.runtime.onStartup.addListener(() => {
  ensureRefererRule();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config?.newValue) {
    const before = { ...DEFAULT_CONFIG, ...changes.config.oldValue };
    const after = { ...DEFAULT_CONFIG, ...changes.config.newValue };
    if (before.blockPcdn !== after.blockPcdn || before.blockJunk !== after.blockJunk) {
      syncRulesets(after);
    }
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStats.delete(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'CHECK_FLUX' && (sender.url === chrome.runtime.getURL('popup.html') || sender.origin === 'https://www.douyin.com')) {
    request({type:'FLUX_PING'}).then(sendResponse,()=>sendResponse({ok:false}));
    return true;
  }
  if (msg?.type === 'REPORT_STATS' && sender.tab?.id != null) {
    const prev = tabStats.get(sender.tab.id) || {};
    tabStats.set(sender.tab.id, { ...prev, ...msg.stats });
    sendResponse({ ok: true });
    return;
  }

  if (msg?.type === 'GET_TAB_STATS') {
    sendResponse({ stats: tabStats.get(msg.tabId) || null });
    return;
  }

  if (sender.tab?.id == null || sender.origin !== 'https://www.douyin.com') return;
  handle(msg, sender.tab.id).then(sendResponse, (e) => sendResponse({ ok: false, error: e.message }));
  return true;
});

const FLUX = 'nfdefdofgcinknlahjlpblekbfdfbnmm';
const session = chrome.storage.session;
const request = (data) => chrome.runtime.sendMessage(FLUX, data);
const mediaDomains = [
  'douyin.com',
  'douyinvod.com',
  'byteimg.com',
  'zjcdn.com',
  'pstatp.com',
  'snssdk.com',
  'amemv.com',
  'toutiaovod.com',
  'douyinpic.com',
  'douyincdn.com',
  'bytedance.com',
  'bytecdn.cn',
  'ibytedtos.com',
  'volccdn.com',
  'douyinstatic.com',
];
function allowed(url) {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      mediaDomains.some((d) => u.hostname === d || u.hostname.endsWith('.' + d))
    );
  } catch {
    return false;
  }
}
function filename(raw) {
  const ext = /\.(mp4|mp3|m4a|webp)$/i.exec(raw)?.[0];
  if (!ext) throw Error('不支持的媒体格式');
  return (
    (raw
      .slice(0, -ext.length)
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .trim()
      .replace(/^\.+/, '')
      .slice(0, 72) || 'douyin') + ext
  );
}
async function report(event) {
  const { token, ...data } = event;
  const route = (await session.get(token))[token];
  if (!route) return;
  if (['done', 'error', 'cancelled'].includes(data.status)) await session.remove(token);
  await chrome.tabs
    .sendMessage(route.tabId, { type: 'DL_EVENT', event: { ...data, jobId: route.jobId } })
    .catch(() => {});
}
chrome.runtime.onMessageExternal.addListener((m, s, reply) => {
  if (s.id !== FLUX || m.type !== 'FLUX_EVENT') return;
  report({ ...m.event, viaFlux: true }).then(() => reply(true));
  return true;
});
const nativeChecks = new Map();
function nativeState(id) {
  const check = (nativeChecks.get(id) || Promise.resolve())
    .catch(() => {})
    .then(() => checkNative(id))
    .finally(() => {
      if (nativeChecks.get(id) === check) nativeChecks.delete(id);
    });
  nativeChecks.set(id, check);
  return check;
}
async function checkNative(id) {
  const key = 'native:' + id;
  const token = (await session.get(key))[key];
  if (!token) return;
  const [d] = await chrome.downloads.search({ id });
  if (d?.state === 'in_progress') return;
  await session.remove(key);
  await report({
    token,
    status: d?.state === 'complete' ? 'done' : d?.error === 'USER_CANCELED' ? 'cancelled' : 'error',
    total: d?.bytesReceived,
    error: d?.error,
  });
}
chrome.downloads.onChanged.addListener((d) => {
  if (d.state) nativeState(d.id);
});
async function handle({ type, payload: p }, tabId) {
  if (type === 'PROBE_AWEME') {
    // A missing or unsupported platform track must not block original probing.
    const tracks = (Array.isArray(p?.tracks) ? p.tracks : [])
      .map((track) => ({ ...track, urls: Array.isArray(track?.urls) ? track.urls.filter(allowed) : [] }))
      .filter((track) => track.urls.length);
    return probeAweme({ ...p, tracks });
  }
  if (type === 'CANCEL_DOWNLOAD') {
    const all = await session.get(null);
    const token = Object.keys(all).find((k) => all[k].tabId === tabId && all[k].jobId === p.jobId);
    if (!token) return { ok: false };
    const native = Object.keys(all).find((k) => all[k] === token);
    if (!native) return request({ type: 'FLUX_CANCEL', token });
    await chrome.downloads.cancel(Number(native.slice(7)));
    return { ok: true };
  }
  if (!['START_DOWNLOAD', 'DOWNLOAD_BATCH_IMAGES'].includes(type)) throw Error('未知请求');
  const images = type === 'DOWNLOAD_BATCH_IMAGES';
  const items = images ? p.items : [p];
  if (!Array.isArray(items) || !items.length || items.length > 100) throw Error('无效任务');
  // Only fall back before submitting. A lost acknowledgement must not duplicate a download.
  const ready = await request({ type: 'FLUX_PING' }).catch(() => null);
  if (ready && !ready.ok) throw Error(ready.error);
  for (const item of items) {
    const urls = [...new Set([item.url, ...(item.fallbackUrls || [])].filter(allowed))].slice(0, 12);
    if (!urls.length) throw Error('不支持的媒体地址');
    const name = filename(item.filename);
    const token = crypto.randomUUID();
    if (!images) await session.set({ [token]: { tabId, jobId: p.jobId } });
    try {
      if (ready) {
        const res = await request({
          type: 'FLUX_START',
          token,
          urls,
          filename: name,
          native: images,
        });
        if (!res?.ok) throw Error(res?.error || '流汐未确认任务');
      } else {
        const id = await chrome.downloads.download({
          url: urls[0],
          filename: name,
          conflictAction: 'uniquify',
        });
        if (!images) {
          await session.set({ ['native:' + id]: token });
          await report({ token, status: 'native' });
          await nativeState(id);
        }
      }
    } catch (e) {
      await session.remove(token);
      throw e;
    }
  }
  return { ok: true, count: items.length, viaFlux: !!ready };
}
