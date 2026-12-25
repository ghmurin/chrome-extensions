// Runs ONLY on homepage / feed / search pages.
// Feed optimizations: early anchor trigger, batch prefetch and cover decoding.
(() => {
  if (window.__BILIBOOST_FEED_GUARD__) return;
  window.__BILIBOOST_FEED_GUARD__ = true;

  const CFG_KEY = '__biliboost_v1__';
  const DEFAULT_CFG = {
    imgH2: true,
    prefetchFeed: true,
    blockHoverPreview: false,
  };

  function getCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) return { ...DEFAULT_CFG, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_CFG;
  }

  let cfg = getCfg();
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === 'BILIBOOST_BRIDGE' && e.data?.type === 'CONFIG') {
      cfg = { ...DEFAULT_CFG, ...e.data.config };
    }
  });

  const isHomePage = location.pathname === '/' || location.pathname === '/en';
  const log = (...args) => console.debug('[BiliBoost]', ...args);

  let consecutiveStallNudges = 0;
  let lastScrollHeight = 0;

  if (isHomePage) {
    window.addEventListener(
      'scroll',
      () => {
        consecutiveStallNudges = 0;
      },
      { passive: true }
    );
  }

  // Save native APIs at document_start (before Bilibili's bundle caches them)
  const origGetBCR = Element.prototype.getBoundingClientRect;
  const nativeSetTimeout = window.setTimeout;
  const nativeFetch = window.fetch.bind(window);

  // Trigger feed loading early without changing page timers.
  if (cfg.prefetchFeed && isHomePage) {
    Element.prototype.getBoundingClientRect = function () {
      const rect = origGetBCR.call(this);
      if (
        this.classList &&
        this.classList.contains('load-more-anchor') &&
        (rect.top !== 0 || rect.bottom !== 0)
      ) {
        const shiftedTop = rect.top - 1200;
        const shiftedBottom = rect.bottom - 1200;
        return {
          x: rect.x,
          y: shiftedTop,
          width: rect.width,
          height: rect.height,
          top: shiftedTop,
          bottom: shiftedBottom,
          left: rect.left,
          right: rect.right,
          toJSON: () => rect.toJSON(),
        };
      }
      return rect;
    };

    // Proactive auto-nudge: keep ~1.5 screens (1000px) of real rendered cards below the viewport
    setInterval(() => {
      if (!cfg.prefetchFeed || document.visibilityState !== 'visible') return;
      const anchor = document.querySelector('.load-more-anchor');
      if (!anchor) return;
      const realRect = origGetBCR.call(anchor);
      if (realRect.top === 0 && realRect.bottom === 0) return;

      const curHeight = document.documentElement.scrollHeight;
      if (curHeight !== lastScrollHeight) {
        lastScrollHeight = curHeight;
        consecutiveStallNudges = 0;
      }

      if (realRect.bottom < window.innerHeight + 1000) {
        if (consecutiveStallNudges >= 6) return; // stop if page reached end / guest cap
        consecutiveStallNudges++;
        window.dispatchEvent(new Event('scroll'));
        log(`anchor nudged (realBottom=${Math.round(realRect.bottom)}px)`);
      }
    }, 350);
  }

  // Compact MD5 for WBI signing
  const SHIFTS = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = Array.from({ length: 64 }, (_, i) =>
    Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
  );
  const rotl = (v, s) => ((v << s) | (v >>> (32 - s))) >>> 0;
  const toHexLE = (n) => {
    let h = '';
    for (let i = 0; i < 4; i++) h += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    return h;
  };
  function md5(str) {
    const bytes = new TextEncoder().encode(str);
    const bitLen = bytes.length * 8;
    const paddedLen = (((bytes.length + 8) >> 6) + 1) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLen >>> 0, true);
    view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < paddedLen; off += 64) {
      for (let j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
        else { F = C ^ (B | ~D); g = (7 * i) & 15; }
        const sum = (A + F + K[i] + M[g]) >>> 0;
        A = D; D = C; C = B; B = (B + rotl(sum, SHIFTS[i])) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return toHexLE(a0) + toHexLE(b0) + toHexLE(c0) + toHexLE(d0);
  }

  const MIXIN_TAB = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
  ];

  let mixinKeyPromise = null;
  function getMixinKey() {
    if (!mixinKeyPromise) {
      mixinKeyPromise = nativeFetch('https://api.bilibili.com/x/web-interface/nav', {
        credentials: 'include',
      })
        .then((r) => r.json())
        .then((j) => {
          const img = j?.data?.wbi_img?.img_url || '';
          const sub = j?.data?.wbi_img?.sub_url || '';
          const stem = (u) => {
            const tail = u.slice(u.lastIndexOf('/') + 1);
            const dot = tail.indexOf('.');
            return dot >= 0 ? tail.slice(0, dot) : tail;
          };
          const raw = stem(img) + stem(sub);
          if (raw.length < 32) return '';
          return MIXIN_TAB.map((i) => raw[i] || '').join('').slice(0, 32);
        })
        .catch(() => '');
    }
    return mixinKeyPromise;
  }

  async function signParams(paramsObj) {
    const mixin = await getMixinKey();
    if (!mixin) return null;
    const wts = Math.floor(Date.now() / 1000);
    const merged = { ...paramsObj, wts };
    delete merged.w_rid;
    const chrFilter = /[!'()*]/g;
    const query = Object.keys(merged)
      .sort()
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(merged[k] ?? '').replace(chrFilter, ''))}`)
      .join('&');
    return `${query}&w_rid=${md5(query + mixin)}`;
  }

  // Prewarm exact .avif cover URLs AND pre-decode them into GPU/RAM bitmaps
  const warmPool = [];
  function normalizeAndPrewarmCovers(items) {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const pic = item?.pic;
      if (typeof pic !== 'string' || !pic.includes('hdslb.com/bfs/')) continue;
      let cleanPic = pic.startsWith('//') ? `https:${pic}` : pic.replace(/^http:/, 'https:');
      if (cfg.imgH2) {
        cleanPic = cleanPic.replace(/^https:\/\/i[12]\.hdslb\.com/, 'https://i0.hdslb.com');
        item.pic = cleanPic;
      }
      const avifUrl = cleanPic.includes('@')
        ? (cleanPic.endsWith('.avif') ? cleanPic : `${cleanPic}.avif`)
        : `${cleanPic}@672w_378h_1c_!web-home-common-cover.avif`;
      const img = new Image();
      img.decoding = 'async';
      img.src = avifUrl;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
      warmPool.push(img);
    }
    if (warmPool.length > 80) warmPool.splice(0, warmPool.length - 80);
  }

  // 2-batch FIFO speculative prefetch queue with sequential fill & bvid deduplication
  const MAX_QUEUE = 2;
  const MAX_SEEN_BVIDS = 500;
  const prefetchQueue = [];
  const seenBvids = new Set();
  let lastTemplateParams = null;
  let nextFreshIdx = 2;
  let nextFetchRow = 4;
  let prefetchPumpRunning = false;

  function recordSeenKey(key) {
    if (!key) return;
    if (seenBvids.size >= MAX_SEEN_BVIDS) {
      const oldest = seenBvids.values().next().value;
      if (oldest !== undefined) seenBvids.delete(oldest);
    }
    seenBvids.add(key);
  }

  function seedSeenFromDom() {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    try {
      const links = document.querySelectorAll(
        '.bili-feed-card a[href*="/video/BV"], .feed-card a[href*="/video/BV"]'
      );
      for (const a of links) {
        const m = String(a.href || '').match(/\/video\/(BV[a-zA-Z0-9]+)/);
        if (m) recordSeenKey(m[1]);
      }
    } catch {
      // ignore
    }
  }

  function dedupeItems(items) {
    if (!Array.isArray(items)) return [];
    seedSeenFromDom();
    const kept = [];
    for (const item of items) {
      const key = item?.bvid || (item?.id != null ? `id:${item.id}` : '');
      if (key && seenBvids.has(key)) continue;
      if (key) recordSeenKey(key);
      kept.push(item);
    }
    return kept;
  }

  function fetchOneBatch(baseParams) {
    const params = {
      ...(baseParams || lastTemplateParams || {
        web_location: '1430650',
        y_num: '4',
        fresh_type: '4',
        feed_version: 'V8',
        homepage_ver: '1',
        ps: '12',
      }),
    };
    const idx = nextFreshIdx++;
    const row = nextFetchRow;
    nextFetchRow += 3;
    params.fresh_idx = String(idx);
    params.fresh_idx_1h = String(idx);
    params.fetch_row = String(row);
    if (params.brush) params.brush = String(idx);

    return (async () => {
      try {
        const qs = await signParams(params);
        if (!qs) return null;
        const resp = await nativeFetch(
          `https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd?${qs}`,
          { credentials: 'include' }
        );
        if (!resp.ok) return null;
        const json = await resp.json();
        if (json?.code !== 0 || !Array.isArray(json?.data?.item) || json.data.item.length === 0) {
          return null;
        }
        const deduped = dedupeItems(json.data.item);
        if (deduped.length === 0) return null;
        json.data.item = deduped;
        normalizeAndPrewarmCovers(deduped);
        log(`prefetch ready (idx=${idx}, items=${deduped.length}, queue=${prefetchQueue.length})`);
        return { text: JSON.stringify(json), status: resp.status, statusText: resp.statusText };
      } catch {
        return null;
      }
    })();
  }

  function fillPrefetchQueue(baseParams) {
    if (!cfg.prefetchFeed || !isHomePage || prefetchPumpRunning) return;
    if (prefetchQueue.length >= MAX_QUEUE) return;
    prefetchPumpRunning = true;
    (async () => {
      try {
        while (cfg.prefetchFeed && isHomePage && prefetchQueue.length < MAX_QUEUE) {
          const batchPromise = fetchOneBatch(baseParams || lastTemplateParams);
          prefetchQueue.push(batchPromise);
          const result = await batchPromise;
          if (!result) break;
        }
      } finally {
        prefetchPumpRunning = false;
      }
    })();
  }

  if (isHomePage) {
    nativeSetTimeout(() => fillPrefetchQueue(), 500);
  }

  function isPreviewStream(url) {
    if (typeof url !== 'string') return false;
    return (
      url.includes('/x/player/wbi/playurl') ||
      url.includes('/x/player/playurl') ||
      url.includes('/x/player/videoshot') ||
      url.includes('/x/v2/dm/web/seg.so')
    );
  }

  function isRcmdUrl(url) {
    return typeof url === 'string' && url.includes('/x/web-interface/wbi/index/top/feed/rcmd');
  }

  window.fetch = async function (input) {
    const url = typeof input === 'string' ? input : input?.url || '';

    if (cfg.blockHoverPreview && isPreviewStream(url)) {
      return new Response('{"code":-404,"message":"preview disabled"}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (cfg.prefetchFeed && isHomePage && isRcmdUrl(url)) {
      try {
        const u = new URL(url, location.origin);
        const obj = {};
        u.searchParams.forEach((v, k) => { obj[k] = v; });
        lastTemplateParams = obj;
        const curIdx = parseInt(obj.fresh_idx, 10);
        if (curIdx >= nextFreshIdx) nextFreshIdx = curIdx + 1;
        const curRow = parseInt(obj.fetch_row, 10);
        if (curRow >= nextFetchRow) nextFetchRow = curRow + 3;
      } catch {
        // ignore
      }

      if (prefetchQueue.length > 0) {
        const cached = await prefetchQueue.shift();
        fillPrefetchQueue(lastTemplateParams);
        if (cached) {
          log(`rcmd HIT 0ms! (remaining queue=${prefetchQueue.length})`);
          return new Response(cached.text, {
            status: cached.status,
            statusText: cached.statusText,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          });
        }
      }

      const resp = await nativeFetch.apply(window, arguments);
      resp
        .clone()
        .json()
        .then((j) => {
          if (Array.isArray(j?.data?.item)) {
            for (const item of j.data.item) {
              const key = item?.bvid || (item?.id != null ? `id:${item.id}` : '');
              if (key) recordSeenKey(key);
            }
          }
          normalizeAndPrewarmCovers(j?.data?.item);
        })
        .catch(() => {});
      fillPrefetchQueue(lastTemplateParams);
      return resp;
    }

    return nativeFetch.apply(window, arguments);
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (_m, url) {
    this.__bbUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (cfg.blockHoverPreview && isPreviewStream(this.__bbUrl)) {
      return;
    }
    return origSend.apply(this, arguments);
  };
})();
