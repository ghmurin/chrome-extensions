const DEFAULT_CONFIG = {
  imgH2: true,
  prefetchFeed: true,
  blockJunk: true,
  blockHoverPreview: false,
  smoothScroll: true,
  cdnMode: 'auto', // auto | ali | cos | hw | estgoss | estgcos | origin
  blockAv1: true,
};

const tabStats = new Map();

async function syncRulesets(cfg) {
  const enableRulesetIds = [];
  const disableRulesetIds = [];

  (cfg.imgH2 ? enableRulesetIds : disableRulesetIds).push('img_h2_redirect');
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

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading') tabStats.delete(tabId);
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
