const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(__dirname + '/../src/video_cdn.js', 'utf8');

const postedStats = [];
let perfCallback = null;

class MockPerformanceObserver {
  constructor(cb) {
    perfCallback = cb;
  }
  observe() {}
}

const window = {
  addEventListener() {},
  postMessage(msg) {
    if (msg?.source === 'BILIBOOST_VIDEO' && msg?.type === 'STATS') {
      postedStats.push(msg.stats);
    }
  },
  fetch() {},
};

const ctx = {
  window,
  URL,
  localStorage: { getItem: () => null },
  XMLHttpRequest: class {},
  PerformanceObserver: MockPerformanceObserver,
};

vm.runInNewContext(source, ctx, { timeout: 1000 });

// Simulate __playinfo__ with:
// - H.264 1080p containing UPOS + PCDN
// - HEVC 1080p containing ONLY PCDN (mcdn /v1/resource/ + mountaintoys /upgcxcode/)
// - AV1 1080p (should be stripped)
window.__playinfo__ = {
  data: {
    dash: {
      video: [
        {
          id: 80,
          codecid: 7,
          baseUrl: 'https://b-1.edge.mountaintoys.cn/upgcxcode/a.m4s',
          backupUrl: ['https://upos-sz-mirrorcoso1.bilivideo.com/upgcxcode/a.m4s'],
        },
        {
          id: 80,
          codecid: 12,
          baseUrl: 'https://xy1.mcdn.bilivideo.cn/v1/resource/upgcxcode/b.m4s',
          backupUrl: [
            'https://b-2.edge.mountaintoys.cn/upgcxcode/b.m4s',
            'https://b-3.edge.mountaintoys.cn/upgcxcode/b.m4s',
          ],
        },
        {
          id: 80,
          codecid: 13,
          baseUrl: 'https://upos-sz-mirrorcoso1.bilivideo.com/upgcxcode/av1.m4s',
          backupUrl: [],
        },
      ],
      audio: [
        {
          id: 30280,
          baseUrl: 'https://b-a.edge.mountaintoys.cn/upgcxcode/audio.m4s',
          backupUrl: [],
        },
      ],
    },
  },
};

const videos = window.__playinfo__.data.dash.video;
assert.equal(videos.length, 2, 'AV1 stream should be removed');

// H.264 promoted to UPOS
assert.equal(new URL(videos[0].baseUrl).hostname, 'upos-sz-mirrorcoso1.bilivideo.com');

// HEVC all-PCDN stream should synthesize UPOS at front, skip /v1/resource/, keep PCDN backups
assert.equal(new URL(videos[1].baseUrl).hostname, 'upos-sz-mirrorcoso1.bilivideo.com');
assert.equal(new URL(videos[1].baseUrl).pathname, '/upgcxcode/b.m4s');
assert.ok(
  videos[1].backupUrl.some((u) => u.includes('mcdn.bilivideo.cn/v1/resource/')),
  'Original mcdn URL should remain in backupUrl'
);

// Audio all-PCDN stream also gets UPOS fallback
const audio = window.__playinfo__.data.dash.audio[0];
assert.equal(new URL(audio.baseUrl).hostname, 'upos-sz-mirrorcoso1.bilivideo.com');

// PerformanceObserver updates activeHost to the actual .m4s host streamed
assert.ok(typeof perfCallback === 'function', 'PerformanceObserver should be registered');
perfCallback({
  getEntries: () => [{ name: 'https://cn-gddg-cm-01-02.bilivideo.com/upgcxcode/b.m4s?foo=1' }],
});
const latest = postedStats[postedStats.length - 1];
assert.equal(latest.activeHost, 'cn-gddg-cm-01-02.bilivideo.com');
assert.equal(latest.hostLevel, 'good');

console.log('video-cdn PASS');
