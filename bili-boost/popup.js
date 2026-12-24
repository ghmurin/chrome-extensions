const $ = (id) => document.getElementById(id);

const DEFAULT_CONFIG = {
  imgH2: true,
  prefetchFeed: true,
  blockJunk: true,
  blockHoverPreview: false,
  smoothScroll: true,
  cdnMode: 'auto',
  blockAv1: true,
};

let activeTabId = null;

function render(cfg) {
  $('cdnMode').value = cfg.cdnMode || 'auto';
  $('prefetchFeed').checked = Boolean(cfg.prefetchFeed);
  $('imgH2').checked = Boolean(cfg.imgH2);
  $('blockJunk').checked = Boolean(cfg.blockJunk);
  $('blockHoverPreview').checked = Boolean(cfg.blockHoverPreview);
  $('smoothScroll').checked = Boolean(cfg.smoothScroll);
  $('blockAv1').checked = Boolean(cfg.blockAv1);
}

function save() {
  chrome.storage.local.set({
    config: {
      cdnMode: $('cdnMode').value,
      prefetchFeed: $('prefetchFeed').checked,
      imgH2: $('imgH2').checked,
      blockJunk: $('blockJunk').checked,
      blockHoverPreview: $('blockHoverPreview').checked,
      smoothScroll: $('smoothScroll').checked,
      blockAv1: $('blockAv1').checked,
    },
  });
}

async function init() {
  const res = await chrome.storage.local.get('config');
  render({ ...DEFAULT_CONFIG, ...(res.config || {}) });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) {
    activeTabId = tab.id;
    chrome.runtime.sendMessage({ type: 'GET_TAB_STATS', tabId: tab.id }, (resp) => {
      const s = resp?.stats;
      if (s?.activeHost) {
        const badge = $('hostBadge');
        badge.textContent = s.hostTag || '已连接';
        badge.className = `badge ${s.hostLevel || 'neutral'}`;
        $('hostName').textContent = s.activeHost;
      }
    });
  }

  for (const id of ['cdnMode', 'prefetchFeed', 'imgH2', 'blockJunk', 'blockHoverPreview', 'smoothScroll', 'blockAv1']) {
    $(id).addEventListener('change', save);
  }

  $('reloadBtn').addEventListener('click', () => {
    if (activeTabId != null) {
      chrome.tabs.reload(activeTabId);
      window.close();
    }
  });
}

init();
