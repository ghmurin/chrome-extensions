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
  el('grant').hidden = !folder || granted;
  el('clear').hidden = !folder;
}
function action(fn) {
  return async () => {
    el('error').textContent = '';
    try {
      await fn();
      await show();
    } catch (e) {
      if (e.name !== 'AbortError')
        el('error').textContent = '操作失败，请尝试选择「下载」下的子文件夹。' + e.message;
    }
  };
}
el('pick').onclick = action(async () => {
  const dir = await window.showDirectoryPicker({ ...mode, startIn: 'downloads', id: 'flux-output' });
  if ((await dir.queryPermission(mode)) !== 'granted') throw Error('未获得写入权限');
  await directorySetting(dir);
});
el('grant').onclick = action(() => folder.requestPermission(mode));
el('clear').onclick = action(() => directorySetting(null));
show();
