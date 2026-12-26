// FileSystemHandle is structured-cloneable in IndexedDB. Chrome extension
// messaging and chrome.storage only carry JSON, so share the handle here.
async function directorySetting(value) {
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open('flux-settings', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('settings');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('settings', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('settings');
      const r =
        value === undefined
          ? store.get('folder')
          : value === null
            ? store.delete('folder')
            : store.put(value, 'folder');
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function newOutput(dir, filename) {
  const dot = filename.lastIndexOf('.');
  for (let n = 0; n < 1000; n++) {
    const name = n ? filename.slice(0, dot) + ' (' + n + ')' + filename.slice(dot) : filename;
    try {
      await dir.getFileHandle(name);
      continue;
    } catch (e) {
      if (e.name === 'TypeMismatchError') continue;
      if (e.name !== 'NotFoundError') throw e;
    }
    const handle = await dir.getFileHandle(name, { create: true });
    const empty = await handle.getFile();
    if (!empty.size) return { dir, handle, name, modified: empty.lastModified };
  }
  throw Error('同名文件过多，请更换保存目录');
}
async function removePlaceholder(out) {
  if (!out) return;
  const current = await out.dir.getFileHandle(out.name);
  const file = await current.getFile();
  if (!file.size && file.lastModified === out.modified && (await current.isSameEntry(out.handle)))
    await out.dir.removeEntry(out.name);
}
