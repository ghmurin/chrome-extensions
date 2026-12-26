const DEFAULT_CONFIG = {
  maxQuality: true,       // 强制最高画质 & 最高码率 & 128k 音轨
  blockPcdn: true,        // 屏蔽 PCDN 调度 (vc-gate-edge.ndcpp.com + openPCDN=false)
  boostPreload: true,     // 激进预加载与大缓存窗口 (20s/60s)
  filterLiveAds: true,    // 推荐流剔除直播间与广告卡片
  blockJunk: true,        // 拦截 AppLog / Slardar 埋点与小游戏预载
  srMode: 'vivid',        // 'vivid' (极锐通透) | 'cinema' (自然超清) | 'anime' (动漫游戏) | 'off'
  srStrength: 0.78,       // 超分锐化强度 0.2 ~ 1.2
  splitCompare: false,    // 左右分屏对比 (Alt+S)
};

const tabStats = new Map();
const blobUrlByDownloadId = new Map();
let creatingOffscreen = null;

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

// Ensure offscreen fetches to Douyin/ByteDance CDNs carry Referer: https://www.douyin.com/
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
            requestHeaders: [
              { header: 'Referer', operation: 'set', value: 'https://www.douyin.com/' },
            ],
          },
          condition: {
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

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  creatingOffscreen = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS'],
      justification: 'Multi-threaded HTTP Range video download and MP4 moov metadata probing',
    })
    .finally(() => {
      creatingOffscreen = null;
    });
  await creatingOffscreen;
}

function sanitizeFilename(name) {
  return String(name || 'douyin_video')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'douyin_video';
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

chrome.downloads.onChanged.addListener((delta) => {
  if (!delta.state) return;
  if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
    const blobUrl = blobUrlByDownloadId.get(delta.id);
    if (blobUrl) {
      blobUrlByDownloadId.delete(delta.id);
      chrome.runtime.sendMessage({ target: 'offscreen', type: 'REVOKE_BLOB_URL', blobUrl }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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

  if (msg?.type === 'PROBE_AWEME') {
    ensureOffscreen()
      .then(() =>
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'PROBE_AWEME',
          payload: msg.payload,
        })
      )
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'START_DOWNLOAD') {
    const tabId = sender.tab?.id;
    const safeName = sanitizeFilename(msg.payload?.filename);
    ensureOffscreen()
      .then(() =>
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'START_DOWNLOAD',
          payload: { ...msg.payload, filename: safeName, tabId },
        })
      )
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'CANCEL_DOWNLOAD') {
    chrome.runtime
      .sendMessage({ target: 'offscreen', type: 'CANCEL_DOWNLOAD', payload: msg.payload })
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.type === 'DOWNLOAD_BATCH_IMAGES') {
    const items = Array.isArray(msg.payload?.items) ? msg.payload.items : [];
    Promise.all(
      items.map((item) =>
        chrome.downloads.download({
          url: item.url,
          filename: sanitizeFilename(item.filename),
          conflictAction: 'uniquify',
          saveAs: false,
        })
      )
    )
      .then((ids) => sendResponse({ ok: true, count: ids.length }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'SAVE_BLOB_URL') {
    chrome.downloads
      .download({
        url: msg.blobUrl,
        filename: sanitizeFilename(msg.filename),
        conflictAction: 'uniquify',
        saveAs: false,
      })
      .then((downloadId) => {
        blobUrlByDownloadId.set(downloadId, msg.blobUrl);
        sendResponse({ ok: true, downloadId });
      })
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'SAVE_DIRECT_URL') {
    chrome.downloads
      .download({
        url: msg.url,
        filename: sanitizeFilename(msg.filename),
        conflictAction: 'uniquify',
        saveAs: false,
      })
      .then((downloadId) => sendResponse({ ok: true, downloadId }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'OFFSCREEN_DL_EVENT' && msg.tabId != null) {
    chrome.tabs.sendMessage(msg.tabId, { type: 'DL_EVENT', event: msg.event }).catch(() => {});
    sendResponse({ ok: true });
    return;
  }
});
