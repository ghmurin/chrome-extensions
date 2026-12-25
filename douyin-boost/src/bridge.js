const CFG_KEY = '__douyinboost_v1__';
const DEFAULT_CFG = {
  maxQuality: true,
  blockPcdn: true,
  boostPreload: true,
  filterLiveAds: true,
  blockJunk: true,
  srMode: 'vivid',
  srStrength: 0.78,
  splitCompare: false,
};

function applyConfig(cfg) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  window.postMessage({ source: 'DOUYINBOOST_BRIDGE', type: 'CONFIG', config: cfg }, '*');
}

chrome.storage.local.get('config', (res) => {
  applyConfig({ ...DEFAULT_CFG, ...(res.config || {}) });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config?.newValue) {
    applyConfig({ ...DEFAULT_CFG, ...changes.config.newValue });
  }
});

window.addEventListener('message', (e) => {
  if (e.source === window && e.data?.source === 'DOUYINBOOST_MAIN' && e.data?.type === 'STATS') {
    chrome.runtime.sendMessage({ type: 'REPORT_STATS', stats: e.data.stats }).catch(() => {});
  }
  if (e.source === window && e.data?.source === 'DOUYINBOOST_MAIN' && e.data?.type === 'UPDATE_CFG') {
    chrome.storage.local.get('config', (res) => {
      const next = { ...DEFAULT_CFG, ...(res.config || {}), ...(e.data.patch || {}) };
      chrome.storage.local.set({ config: next });
    });
  }
});
