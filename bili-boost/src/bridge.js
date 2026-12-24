const CFG_KEY = '__biliboost_v1__';
const DEFAULT_CFG = {
  imgH2: true,
  prefetchFeed: true,
  blockJunk: true,
  blockHoverPreview: false,
  smoothScroll: true,
  cdnMode: 'auto',
  blockAv1: true,
};

function applyConfig(cfg) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  const root = document.documentElement;
  if (root) {
    root.setAttribute('data-biliboost-smooth', cfg.smoothScroll ? '1' : '0');
    root.setAttribute('data-biliboost-no-preview', cfg.blockHoverPreview ? '1' : '0');
  }
  window.postMessage({ source: 'BILIBOOST_BRIDGE', type: 'CONFIG', config: cfg }, '*');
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
  if (e.source === window && e.data?.source === 'BILIBOOST_VIDEO' && e.data?.type === 'STATS') {
    chrome.runtime.sendMessage({ type: 'REPORT_STATS', stats: e.data.stats }).catch(() => {});
  }
});
