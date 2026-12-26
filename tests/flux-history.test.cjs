const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

test('repeat failures collapse, successful retries replace failures, unrelated versions survive', async () => {
  let handler,
    granted = false;
  const runtime = {
    onMessage: {
      addListener(fn) {
        handler = fn;
      },
    },
    sendMessage: async () => ({ ok: true }),
  };
  const context = {
    crypto: webcrypto,
    TextEncoder,
    AbortController,
    chrome: { runtime },
    directorySetting: async () => ({
      name: 'test',
      queryPermission: async () => (granted ? 'granted' : 'prompt'),
    }),
    transfer: async () => ({ direct: true, total: 42 }),
    discard: async () => {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../flux/engine.js'), 'utf8'), context);
  const call = (op, data = {}) =>
    new Promise((resolve) => handler({ target: 'engine', op, ...data }, {}, resolve));
  async function run(id, resourceId) {
    const job = { id, resourceId, filename: 'same.mp4', urls: ['https://example.org/?signature=' + id] };
    await call('start', { job });
    await new Promise((resolve) => setImmediate(resolve));
    return Array.from(await call('list'), (v) => v.id + ':' + v.status);
  }
  await run('one', 'original');
  assert.deepEqual(await run('two', 'original'), ['two:error']);
  await run('other', 'highest');
  granted = true;
  assert.deepEqual(await run('retry', 'original'), ['retry:done', 'other:error']);
  assert.deepEqual(await run('again', 'original'), ['again:done', 'retry:done', 'other:error']);
  await call('dismiss', { id: 'other' });
  assert.equal((await call('list')).length, 2);
});
