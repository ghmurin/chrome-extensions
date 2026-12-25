const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(__dirname + '/../src/feed_guard.js', 'utf8');

async function main() {
  let scheduledPrefetch = null;
  let inFlightRcmd = 0;
  let maxConcurrentRcmd = 0;
  let batchNum = 0;

  const batches = [
    [
      { bvid: 'BV1dom111111', pic: 'https://i1.hdslb.com/bfs/archive/1.jpg' },
      { bvid: 'BV1aaa111111', pic: 'https://i1.hdslb.com/bfs/archive/a.jpg' },
      { bvid: 'BV1bbb111111', pic: 'https://i1.hdslb.com/bfs/archive/b.jpg' },
    ],
    [
      { bvid: 'BV1bbb111111', pic: 'https://i1.hdslb.com/bfs/archive/b.jpg' },
      { bvid: 'BV1ccc111111', pic: 'https://i1.hdslb.com/bfs/archive/c.jpg' },
    ],
  ];

  const nativeFetch = async (url) => {
    const s = String(url);
    if (s.includes('/x/web-interface/nav')) {
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          data: {
            wbi_img: {
              img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
              sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
            },
          },
        }),
      };
    }
    if (s.includes('/top/feed/rcmd')) {
      inFlightRcmd++;
      maxConcurrentRcmd = Math.max(maxConcurrentRcmd, inFlightRcmd);
      await new Promise((r) => setTimeout(r, 15));
      const items = batches[batchNum++] || [];
      inFlightRcmd--;
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ code: 0, data: { item: items } }),
      };
    }
    throw new Error('Unexpected fetch: ' + s);
  };

  const window = {
    addEventListener() {},
    fetch: nativeFetch,
    setTimeout(fn) {
      scheduledPrefetch = fn;
      return 1;
    },
  };

  class MockImage {
    decode() {
      return Promise.resolve();
    }
  }

  class MockResponse {
    constructor(body, init) {
      this._body = body;
      this.status = init?.status || 200;
    }
    async json() {
      return JSON.parse(this._body);
    }
  }

  const ctx = {
    window,
    location: { pathname: '/', origin: 'https://www.bilibili.com' },
    document: {
      visibilityState: 'visible',
      querySelectorAll: () => [{ href: 'https://www.bilibili.com/video/BV1dom111111' }],
    },
    localStorage: { getItem: () => null },
    Element: class {},
    XMLHttpRequest: class {},
    Image: MockImage,
    Response: MockResponse,
    URL,
    TextEncoder,
    Uint8Array,
    Uint32Array,
    DataView,
    setInterval() {},
    console: { debug() {} },
  };

  vm.runInNewContext(source, ctx, { timeout: 1000 });
  assert.ok(typeof scheduledPrefetch === 'function', 'Prefetch timer should be scheduled');
  scheduledPrefetch();

  // Wait for sequential prefetch pump to fill 2 batches
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(maxConcurrentRcmd, 1, 'Prefetch batches should run sequentially');

  const r1 = await window.fetch('https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd?fresh_idx=2&fetch_row=4');
  const j1 = await r1.json();
  assert.deepEqual(
    j1.data.item.map((i) => i.bvid),
    ['BV1aaa111111', 'BV1bbb111111'],
    'DOM duplicate BV1dom111111 should be filtered from batch 1'
  );

  const r2 = await window.fetch('https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd?fresh_idx=3&fetch_row=7');
  const j2 = await r2.json();
  assert.deepEqual(
    j2.data.item.map((i) => i.bvid),
    ['BV1ccc111111'],
    'Cross-batch duplicate BV1bbb111111 should be filtered from batch 2'
  );

  console.log('feed-dedupe PASS');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
