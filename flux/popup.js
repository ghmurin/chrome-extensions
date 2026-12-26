const $ = (id) => document.getElementById(id);
const call = (op, data = {}) => chrome.runtime.sendMessage({ target: 'worker', op, ...data });
const dl = chrome.downloads;
const error = (e) => ($('error').textContent = e.message);
let active = false,
  busy = false;
function size(n) {
  if (!n || n < 0) return '';
  const i = Math.min(3, Math.floor(Math.log2(n) / 10));
  return (n / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + ['B', 'KB', 'MB', 'GB'][i];
}
const rows = new Map();
function timeLabel(timestamp) {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  const hm = d.toTimeString().slice(0, 5);
  return d.toDateString() === new Date().toDateString()
    ? hm
    : d.getMonth() + 1 + '/' + d.getDate() + ' ' + hm;
}
function row(key, name, info, fraction, actions) {
  let el = rows.get(key);
  if (!el) {
    el = document.createElement('article');
    el.innerHTML = '<strong></strong><progress max="1"></progress><div><span></span></div>';
    rows.set(key, el);
  }
  const title = name || '正在获取文件名…';
  if (el.title !== title) {
    el.title = title;
    const suffix = title.match(/(?:\s*\[[^\]]{1,20}\])?(?: \(\d+\))?\.[a-z0-9]{1,8}$/i)?.[0] || '';
    const stem = document.createElement('b');
    stem.textContent = title.slice(0, title.length - suffix.length);
    const tail = document.createElement('small');
    tail.textContent = suffix.trim();
    el.firstChild.replaceChildren(stem, tail);
  }
  const bar = el.querySelector('progress');
  bar.hidden = fraction === undefined;
  if (fraction === null) bar.removeAttribute('value');
  else bar.value = fraction || 0;
  el.querySelector('span').textContent = info;
  const tags = Object.keys(actions).join(',');
  if (tags !== el.dataset.tags) {
    el.dataset.tags = tags;
    el.querySelectorAll('button').forEach((b) => b.remove());
    for (const [label, fn] of Object.entries(actions)) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = async () => {
        try {
          await fn();
          await refresh();
        } catch (e) {
          error(e);
        }
      };
      el.lastChild.append(b);
    }
  }
  return el;
}
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const [pending, current, recent] = await Promise.all([
      call('list'),
      dl.search({ state: 'in_progress' }),
      active ? [] : dl.search({ orderBy: ['-startTime'], limit: 30 }),
    ]);
    const list = [];
    const order = new Map();
    for (const j of pending || []) order.set(j.id, j.finishedAt || Infinity);
    for (const d of [...recent, ...current])
      order.set(d.id, d.state === 'in_progress' ? Infinity : Date.parse(d.endTime || d.startTime) || 0);
    const linked = new Set(
      (pending || [])
        .filter((j) => j.status !== 'error')
        .map((j) => j.nativeId)
        .filter(Boolean),
    );
    for (const j of pending || []) {
      if (['saving', 'native'].includes(j.status)) continue;
      if (j.status === 'done') {
        if (!active)
          list.push(
            row(
              j.id,
              j.filename,
              [timeLabel(j.finishedAt), j.nativeId ? '自动接管' : '', '已直写', j.folder, size(j.total)]
                .filter(Boolean)
                .join(' · '),
              undefined,
              {
                移除记录: () => call('dismiss', { id: j.id }),
              },
            ),
          );
        continue;
      }
      if (j.status === 'error') {
        if (!active)
          list.push(
            row(
              j.id,
              j.filename,
              [
                timeLabel(j.finishedAt),
                j.permissionError
                  ? '此次未写入 · 当时无目录权限'
                  : j.error === 'Failed to fetch'
                    ? '读取失败，请检查网络或链接是否过期'
                    : j.error,
              ].join(' · '),
              undefined,
              { 移除记录: () => call('dismiss', { id: j.id }) },
            ),
          );
        continue;
      }
      const buttons = { 取消: () => call('cancel', { id: j.id }) };
      if (j.status === 'downloading') buttons.暂停 = () => call('pause', { id: j.id });
      if (j.status === 'paused') buttons.继续 = () => call('resume', { id: j.id });
      if (j.status === 'committing') delete buttons.取消;
      const label = {
        committing: '正在保存',
        paused: '已暂停',
        queued: '排队中',
        probing: '检查资源',
        downloading: '下载中',
      }[j.status];
      list.push(
        row(
          j.id,
          j.filename,
          [
            j.nativeId ? '自动接管' : '流汐',
            label,
            j.threads ? j.threads + ' 路' : '',
            j.total ? Math.min(100, Math.floor((100 * (j.downloaded || 0)) / j.total)) + '%' : '',
            j.total ? (size(j.downloaded) || '0 B') + ' / ' + size(j.total) : size(j.downloaded),
            j.status === 'downloading' && j.speedBps ? size(j.speedBps) + '/s' : '',
          ]
            .filter(Boolean)
            .join(' · '),
          j.total ? (j.percent || 0) / 100 : null,
          buttons,
        ),
      );
    }
    $('active').textContent =
      '进行中 ' +
      (current.filter((d) => !linked.has(d.id)).length +
        (pending || []).filter((j) => !['done', 'error', 'saving', 'native'].includes(j.status)).length);
    for (const d of [...current, ...recent.filter((x) => x.state !== 'in_progress')]) {
      if (linked.has(d.id)) continue;
      const running = d.state === 'in_progress';
      const actions = {};
      if (running && !d.paused) actions.暂停 = () => dl.pause(d.id);
      if (d.canResume && (!running || d.paused)) actions.继续 = () => dl.resume(d.id);
      if (running) actions.取消 = () => dl.cancel(d.id);
      if (d.state === 'complete' && d.exists) actions.定位 = () => dl.show(d.id);
      const status = running
        ? d.paused
          ? '已暂停'
          : '下载中'
        : d.state === 'complete'
          ? d.exists
            ? '已完成'
            : '已移走'
          : d.error === 'USER_CANCELED'
            ? '已取消'
            : '中断 · ' + (d.error || '');
      const bytes = [size(d.bytesReceived), running ? size(d.totalBytes) : '']
        .filter(Boolean)
        .join(' / ');
      list.push(
        row(
          d.id,
          d.filename.split(/[\\/]/).pop(),
          [
            running ? '' : timeLabel(d.endTime || d.startTime),
            d.byExtensionId === chrome.runtime.id ? '流汐' : d.byExtensionName?.split(' - ')[0],
            status,
            bytes,
          ]
            .filter(Boolean)
            .join(' · '),
          running ? (d.totalBytes > 0 ? d.bytesReceived / d.totalBytes : null) : undefined,
          actions,
        ),
      );
    }
    const rank = new Map([...rows].map(([key, el]) => [el, order.get(key) || 0]));
    list.sort((a, b) => rank.get(b) - rank.get(a));
    const main = document.querySelector('main');
    if (!list.length) {
      main.innerHTML = active ? '<p>当前没有进行中的下载</p>' : '<p>暂无下载记录</p>';
      rows.clear();
      return;
    }
    main.querySelector('p')?.remove();
    for (const [key, el] of rows)
      if (!list.includes(el)) {
        el.remove();
        rows.delete(key);
      }
    list.forEach((el, i) => {
      if (main.children[i] !== el) main.insertBefore(el, main.children[i] || null);
    });
  } finally {
    busy = false;
  }
}
for (const id of ['all', 'active'])
  $(id).onclick = () => {
    active = id === 'active';
    $('all').classList.toggle('chosen', !active);
    $('active').classList.toggle('chosen', active);
    refresh();
  };
$('folder').onclick = () => dl.showDefaultFolder();
call('source').then((id) => ($('source').value = id));
$('source').oninput = () => {
  $('trust').textContent = '保存';
};
$('trust').onclick = async () => {
  const trusted = $('source').value.trim();
  if (!/^[a-p]{32}$/.test(trusted)) return error(Error('扩展 ID 应为 32 位小写字母 a–p'));
  $('error').textContent = '';
  await chrome.storage.local.set({ trusted });
  $('trust').textContent = '已保存';
};
document.querySelector('form').onsubmit = async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  try {
    const u = new URL($('url').value);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
      throw Error('请输入不含账号密码的 HTTP(S) 链接');
    const allowed =
      /\.(mp4|m4a|mp3|webm|mov|zip|pdf|jpg|png|webp)$/i.test(u.pathname) &&
      (await chrome.permissions.request({ origins: [u.protocol + '//' + u.hostname + '/*'] }));
    const result = await call('submit', { urls: [u.href], native: !allowed });
    if (!result?.ok) throw Error(result?.error || '无法创建下载');
    $('url').value = '';
    refresh();
  } catch (e) {
    error(e);
  }
};
refresh();
setInterval(refresh, 700);

$('directory').onclick = () => chrome.runtime.openOptionsPage();
async function showAuto() {
  const { auto = true, skipUntil = 0 } = await chrome.storage.local.get(['auto', 'skipUntil']);
  const dir = await directorySetting();
  const ready = dir && (await dir.queryPermission({ mode: 'readwrite' })) === 'granted';
  const all = await chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] });
  const paused = skipUntil > Date.now();
  $('location').textContent = dir
    ? ready
      ? '直写目录 · ' + dir.name
      : '直写目录待授权 · ' + dir.name
    : '兼容模式 · 保存到 Chrome 下载目录';
  $('location').classList.toggle('warning', !!dir && !ready);
  $('directory').textContent =
    dir && !ready
      ? '重新授权目录'
      : !auto
        ? '接管已关 · 设置'
        : !ready
          ? '设置直写目录'
          : paused
            ? '接管已暂停 · 设置'
            : all
              ? '自动接管已开启 · 设置'
              : '仅已授权网站 · 设置';
  $('bypass').hidden = !auto || !ready;
  $('bypass').textContent = paused ? '恢复接管' : '暂停接管 5 分钟';
  if (paused) setTimeout(showAuto, skipUntil - Date.now() + 50);
}
$('bypass').onclick = async () => {
  const { skipUntil = 0 } = await chrome.storage.local.get('skipUntil');
  await chrome.storage.local.set({ skipUntil: skipUntil > Date.now() ? 0 : Date.now() + 300000 });
  await showAuto();
};
showAuto();
