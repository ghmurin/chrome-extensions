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

const BOOL_KEYS = ['maxQuality', 'blockPcdn', 'boostPreload', 'filterLiveAds', 'blockJunk', 'splitCompare'];
let currentCfg = { ...DEFAULT_CFG };

function renderCfg() {
  for (const k of BOOL_KEYS) {
    const el = document.getElementById(k);
    if (el) el.checked = !!currentCfg[k];
  }
  const slider = document.getElementById('srStrength');
  const val = document.getElementById('srStrengthVal');
  if (slider) slider.value = String(currentCfg.srStrength);
  if (val) val.textContent = Number(currentCfg.srStrength).toFixed(2);

  document.querySelectorAll('#srModeSeg button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === currentCfg.srMode);
  });
}

function savePatch(patch) {
  currentCfg = { ...currentCfg, ...patch };
  renderCfg();
  chrome.storage.local.set({ config: currentCfg });
}

chrome.storage.local.get('config', (res) => {
  currentCfg = { ...DEFAULT_CFG, ...(res.config || {}) };
  renderCfg();
});

for (const k of BOOL_KEYS) {
  const el = document.getElementById(k);
  if (el) {
    el.addEventListener('change', () => savePatch({ [k]: el.checked }));
  }
}

document.querySelectorAll('#srModeSeg button').forEach((btn) => {
  btn.addEventListener('click', () => savePatch({ srMode: btn.dataset.mode }));
});

const slider = document.getElementById('srStrength');
if (slider) {
  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    document.getElementById('srStrengthVal').textContent = v.toFixed(2);
    savePatch({ srStrength: v });
  });
}

function renderStats(s) {
  if (!s) return;
  const stRes = document.getElementById('stRes');
  const stBitrate = document.getElementById('stBitrate');
  const stHost = document.getElementById('stHost');
  const stSr = document.getElementById('stSr');
  const stFiltered = document.getElementById('stFiltered');

  if (s.videoRes) {
    stRes.textContent = `${s.videoRes}${s.codec ? ' · ' + s.codec : ''}${s.gear ? ' (' + s.gear + ')' : ''}`;
  }
  if (s.videoKbps || s.audioKbps) {
    const vStr = s.videoKbps ? `${(s.videoKbps / 1000).toFixed(2)} Mbps` : '-';
    const aStr = s.audioKbps ? `${s.audioKbps} kbps` : 'auto';
    stBitrate.textContent = `视频 ${vStr} / 音频 ${aStr}`;
  }
  if (s.cdnHost) {
    stHost.textContent = s.cdnHost;
  }
  if (s.srStatus) {
    stSr.textContent = s.srStatus;
  }
  stFiltered.textContent = `直播 ${s.filteredLives || 0} · 广告 ${s.filteredAds || 0} · 劫持 ${s.hijackedVideos || 0} 条`;
}

function pollStats() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs?.[0];
    if (!tab?.id) return;
    chrome.runtime.sendMessage({ type: 'GET_TAB_STATS', tabId: tab.id }, (res) => {
      if (res?.stats) renderStats(res.stats);
    });
  });
}

pollStats();
setInterval(pollStats, 1000);

chrome.runtime.sendMessage({type:'CHECK_FLUX'}).then(result=>{
  document.getElementById('fluxStatus').textContent=result?.needsGrant?'流汐已连接 · 目录待授权':result?.ok?'流汐已连接':result?.error || '流汐未连接 · Chrome 原生';
});
