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

chrome.runtime.onInstalled.addListener(async () => {
  const res = await chrome.storage.local.get('config');
  const merged = { ...DEFAULT_CONFIG, ...(res.config || {}) };
  await chrome.storage.local.set({ config: merged });
  await syncRulesets(merged);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config?.newValue) {
    syncRulesets({ ...DEFAULT_CONFIG, ...changes.config.newValue });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStats.delete(tabId);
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
  }
});
