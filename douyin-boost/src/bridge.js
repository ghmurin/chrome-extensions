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

// Only authorize one media submission per real player click.
let submitUntil = 0;
let probeUntil = 0;
window.addEventListener('click', e => {
  if (!e.isTrusted) return;
  if (e.target.closest?.('.douyinboost-dl-icon')) {
    probeUntil = Date.now() + 3000;
    submitUntil = Date.now() + 35000;
  } else if (e.target.closest?.('.douyinboost-dl-panel button[data-action]')) {
    submitUntil = Date.now() + 3000;
  }
}, true);

window.addEventListener('message', (e) => {
  if (e.source !== window || e.data?.source !== 'DOUYINBOOST_MAIN') return;
  const d = e.data;
  if (d.type === 'STATS') {
    chrome.runtime.sendMessage({ type: 'REPORT_STATS', stats: d.stats }).catch(() => {});
  } else if (d.type === 'UPDATE_CFG') {
    chrome.storage.local.get('config', (res) => {
      const next = { ...DEFAULT_CFG, ...(res.config || {}), ...(d.patch || {}) };
      chrome.storage.local.set({ config: next });
    });
  } else if (d.type === 'DL_REQUEST') {
    const reqId = d.reqId;
    if (d.action === 'PROBE_AWEME') {
      if (Date.now() > probeUntil) return;
      probeUntil = 0;
    } else if (['START_DOWNLOAD','DOWNLOAD_BATCH_IMAGES'].includes(d.action)) {
      if (Date.now() > submitUntil) return;
      submitUntil = 0;
    } else if (d.action !== 'CANCEL_DOWNLOAD' && d.action !== 'CHECK_FLUX') return;
    chrome.runtime
      .sendMessage({ type: d.action, payload: d.payload, reqId })
      .then((res) => {
        window.postMessage(
          { source: 'DOUYINBOOST_BRIDGE', type: 'DL_RESPONSE', reqId, result: res },
          '*'
        );
      })
      .catch((err) => {
        window.postMessage(
          {
            source: 'DOUYINBOOST_BRIDGE',
            type: 'DL_RESPONSE',
            reqId,
            result: { ok: false, error: err?.message || String(err) },
          },
          '*'
        );
      });
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'DL_EVENT') {
    window.postMessage(
      { source: 'DOUYINBOOST_BRIDGE', type: 'DL_EVENT', event: msg.event },
      '*'
    );
  }
});
