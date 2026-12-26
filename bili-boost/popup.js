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
  const isBili = tab?.id != null && /^https:\/\/(?:[\w-]+\.)*bilibili\.com\//i.test(tab.url || '');
  $('reloadBtn').disabled = !isBili;
  if (isBili) {
    activeTabId = tab.id;
    const badge = $('hostBadge');
    const refresh = async () => {
      const resp = await chrome.runtime.sendMessage({ type: 'GET_TAB_STATS', tabId: activeTabId });
      const s = resp?.stats;
      badge.textContent = s?.activeHost ? s.hostTag || '已连接' : '等待播放';
      badge.className = 'badge ' + (s?.hostLevel || 'neutral');
      $('hostName').textContent = s?.activeHost || '在视频播放页自动展示真实命中节点';
    };
    refresh();
    setInterval(refresh, 1000);
  } else {
    $('hostBadge').textContent = '非 B 站页面';
    $('hostName').textContent = '打开 B 站视频后查看节点';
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
