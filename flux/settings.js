const el = (id) => document.getElementById(id);
let folder;
const mode = { mode: 'readwrite' };
async function show() {
  folder = await directorySetting();
  const granted = folder && (await folder.queryPermission(mode)) === 'granted';
  el('state').textContent = folder
    ? (granted ? '直接写入 · ' : '等待授权 · ') + folder.name
    : '兼容模式 · Chrome 下载目录';
  el('hint').textContent = !folder
    ? '先写入浏览器临时空间，完成后复制到下载目录。选择直写目录可省去这次复制。'
    : granted
      ? '保存时无需复制整份文件。直写记录只在流汐面板中显示。'
      : '请重新授权后再下载。为避免额外占用磁盘，不会自动切换到兼容模式。';
  el('pick').textContent = folder ? '更换目录' : '选择子文件夹';
  el('pick').classList.toggle('primary', !folder);
  el('guide').open = !folder;
  el('grant').hidden = !folder || granted;
  el('clear').hidden = !folder;
  await showAuto();
}
function action(fn) {
  return async () => {
    el('error').textContent = '';
    try {
      await fn();
      await show();
    } catch (e) {
      el('error').textContent =
        e.name === 'AbortError'
          ? '没有更改目录。如果看到系统文件提示，请双击进入「下载」里的子文件夹后再选择。'
          : '未能写入，请选择可写的子文件夹。' + e.message;
    }
  };
}
el('pick').onclick = action(async () => {
  const dir = await window.showDirectoryPicker({ ...mode, startIn: 'downloads', id: 'flux-output' });
  if ((await dir.queryPermission(mode)) !== 'granted') throw Error('未获得写入权限');
  // Verify the selected folder before replacing the previous setting.
  const probe = await newOutput(dir, 'flux-check-' + crypto.randomUUID() + '.txt');
  try {
    const writer = await probe.handle.createWritable({ mode: 'exclusive' });
    await writer.abort();
  } finally {
    await removePlaceholder(probe);
  }
  await directorySetting(dir);
});
el('grant').onclick = action(async () => {
  if ((await folder.requestPermission(mode)) !== 'granted') throw Error('目录仍未授权。');
});
el('clear').onclick = action(() => directorySetting(null));

const allSites = { origins: ['https://*/*', 'http://*/*'] };
let expiry;
async function showAuto() {
  const { auto = true, skipUntil = 0 } = await chrome.storage.local.get(['auto', 'skipUntil']);
  const all = await chrome.permissions.contains(allSites);
  const ready = folder && (await folder.queryPermission(mode)) === 'granted';
  clearTimeout(expiry);
  if (skipUntil > Date.now()) expiry = setTimeout(showAuto, skipUntil - Date.now() + 50);
  const state = !auto
    ? '已关闭'
    : skipUntil > Date.now()
      ? '暂停中'
      : !ready
        ? folder
          ? '直写目录待授权'
          : '请先设置直写目录'
        : all
          ? '已开启'
          : '仅已授权网站';
  el('autoStatus').textContent = '自动接管 · ' + state;
  el('enable').textContent = all
    ? skipUntil > Date.now()
      ? '恢复接管'
      : '启用自动接管'
    : '授权所有网站并启用';
  el('enable').hidden = all && auto && skipUntil <= Date.now();
  el('disable').hidden = !auto;
}
el('enable').onclick = async () => {
  try {
    const granted = await chrome.permissions.request(allSites);
    el('authError').textContent = granted ? '' : '授权未完成，原有设置未改变。';
    if (granted) await chrome.storage.local.set({ auto: true, skipUntil: 0 });
    await showAuto();
  } catch (e) {
    el('authError').textContent = e.message;
  }
};
el('disable').onclick = async () => {
  await chrome.storage.local.set({ auto: false, skipUntil: 0 });
  await showAuto();
};
chrome.storage.local.get({ threads: 8, excludedSites: [] }).then(({ threads, excludedSites }) => {
  el('threads').value = String(threads);
  el('excluded').value = excludedSites.join('\n');
});
for (const id of ['threads', 'excluded'])
  el(id).oninput = () => {
    el('ruleStatus').textContent = '更改尚未保存';
  };
el('saveRules').onclick = async () => {
  try {
    const sites = el('excluded')
      .value.split(/\s+/)
      .filter(Boolean)
      .map((raw) => {
        const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
        if (!url.hostname || url.hostname.includes('*')) throw Error();
        return url.hostname;
      });
    await chrome.storage.local.set({
      threads: Number(el('threads').value),
      excludedSites: [...new Set(sites)],
    });
    el('ruleStatus').textContent = '已保存，对新下载生效。';
  } catch {
    el('ruleStatus').textContent = '请检查域名格式。';
  }
};
show();
