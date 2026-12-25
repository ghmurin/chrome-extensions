(() => {
  if (window.__DOUYINBOOST_STREAM_INIT__) return;
  window.__DOUYINBOOST_STREAM_INIT__ = true;

  const CFG_KEY = '__douyinboost_v1__';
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

  let cfg = { ...DEFAULT_CFG };
  try {
    const saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if (saved && typeof saved === 'object') cfg = { ...DEFAULT_CFG, ...saved };
  } catch {
    // ignore
  }

  const stats = {
    videoRes: '',
    codec: '',
    gear: '',
    videoKbps: 0,
    audioKbps: 0,
    cdnHost: '',
    filteredLives: 0,
    filteredAds: 0,
    hijackedVideos: 0,
    srStatus: '',
  };

  // Expose shared state for gpu_sr.js and debugging
  window.__DOUYINBOOST__ = {
    getConfig: () => cfg,
    getStats: () => stats,
    reportStats,
  };

  function reportStats(extra) {
    if (extra) Object.assign(stats, extra);
    try {
      window.postMessage({ source: 'DOUYINBOOST_MAIN', type: 'STATS', stats: { ...stats } }, '*');
    } catch {
      // ignore
    }
  }

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === 'DOUYINBOOST_BRIDGE' && e.data?.type === 'CONFIG') {
      cfg = { ...DEFAULT_CFG, ...(e.data.config || {}) };
      patchRuntimeObjects();
    }
  });

  // 1. Detect native HEVC support & ensure Douyin recognizes it
  const supportsHevc = (() => {
    try {
      return !!(
        window.MediaSource &&
        (MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L120.90"') ||
          MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L120.90"'))
      );
    } catch {
      return false;
    }
  })();

  if (supportsHevc) {
    try {
      localStorage.setItem(
        'IS_SUPPORT_HEVC_TEST_1',
        JSON.stringify({ has_detect: true, is_support: true, pure_support: true })
      );
    } catch {
      // ignore
    }
  }

  // 2. Patch STRATEGY_SERVICE_CONFIG in localStorage (and guard against overwrites)
  const ALL_HIGH_GEARS = [
    'adapt_lowest_4_1',
    'adapt_4_1',
    'normal_4_0',
    'adapt_lowest_1440_1',
    'adapt_1440_1',
    'normal_1440_0',
    'adapt_lowest_1080_1',
    '1080_1_1',
    'normal_1080_0',
    'adapt_lowest_720_1',
    '720_1_1',
    'normal_720_0',
    'normal_540_0',
    'adapt_540_1',
  ];

  function patchStrategyJson(raw) {
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!obj || typeof obj !== 'object') return raw;

      if (cfg.maxQuality && obj.bitrateSelector?.config) {
        const bc = obj.bitrateSelector.config;
        bc.bitrateUpper = 50000000;
        bc.bitrateRange = [500000, 50000000];
        bc.quality_filter = {};
        bc.white_list = Array.from(new Set([...ALL_HIGH_GEARS, ...(bc.white_list || [])]));
      }

      if (cfg.boostPreload) {
        if (obj.preload?.config) {
          obj.preload.config.preloadTime = 20;
          obj.preload.config.preloadMaxCacheCount = 15;
          obj.preload.config.needPreloadCheck = false;
        }
        for (const kind of ['mp4', 'dash']) {
          const ac = obj.adaptRange?.config?.[kind];
          if (ac) {
            ac.rangeMaxDuration = 30;
            ac.rangeMinDuration = 10;
            ac.minTargetCacheDur = 20;
            ac.maxTargetCacheDur = 60;
            ac.minBandwidth = 20000000;
          }
        }
      }

      return typeof raw === 'string' ? JSON.stringify(obj) : obj;
    } catch {
      return raw;
    }
  }

  try {
    const existing = localStorage.getItem('STRATEGY_SERVICE_CONFIG');
    if (existing) {
      localStorage.setItem('STRATEGY_SERVICE_CONFIG', patchStrategyJson(existing));
    }
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === localStorage && k === 'STRATEGY_SERVICE_CONFIG' && typeof v === 'string') {
        v = patchStrategyJson(v);
      }
      return origSetItem.call(this, k, v);
    };
  } catch {
    // ignore
  }

  // 3. Patch live xgplayer preloader / bitrateSelector / pcdnConfig objects
  function patchRuntimeObjects() {
    try {
      const preloaders = [window.newPlayerPreloader, window.playerPreloader];
      for (const pl of preloaders) {
        const c = pl?.config || pl?._config;
        if (!c || typeof c !== 'object') continue;
        if (cfg.blockPcdn && c.pcdnConfig) {
          c.pcdnConfig.openPCDN = false;
          c.pcdnConfig.openPreloadPCDN = false;
          c.pcdnConfig.trackerUrl = '';
        }
        if (cfg.boostPreload) {
          c.preloadTime = 20;
          c.maxBufferLength = 90;
          c.autoPreload = true;
          c.enablePreloadCache = true;
          c.preloadMaxCacheCount = 15;
          if (c.adaptRange) {
            c.adaptRange.rangeMaxDuration = 30;
            c.adaptRange.rangeMinDuration = 10;
            c.adaptRange.minTargetCacheDur = 20;
            c.adaptRange.maxTargetCacheDur = 60;
            c.adaptRange.minBandwidth = 20000000;
          }
        }
      }

      const ruler = window.playerBitrateSelectorRuler;
      if (ruler?._config && cfg.maxQuality) {
        const rc = ruler._config;
        rc.defaultTargetBitrate = 25000000;
        rc.defaultBitrate = 25000000;
        rc.bitrateUpper = 50000000;
        rc.bitrateRange = [500000, 50000000];
        rc.quality_filter = {};
        rc.white_list = Array.from(new Set([...ALL_HIGH_GEARS, ...(rc.white_list || [])]));
        if (rc.playlist_select_bitrate) {
          rc.playlist_select_bitrate.max_speed = 50000000;
        }
      }
    } catch {
      // ignore
    }
  }

  setInterval(patchRuntimeObjects, 1500);

  // 4. Smart max-quality stream scoring & pruning
  const VIDEO_APIS = [
    '/aweme/v1/web/tab/feed',
    '/aweme/v1/web/module/feed',
    '/aweme/v1/web/follow/feed',
    '/aweme/v1/web/familiar/feed',
    '/aweme/v1/web/aweme/detail',
    '/aweme/v1/web/aweme/post',
    '/aweme/v1/web/aweme/favorite',
    '/aweme/v1/web/aweme/related',
    '/aweme/v1/web/general/search',
  ];

  const FEED_ONLY_APIS = [
    '/aweme/v1/web/tab/feed',
    '/aweme/v1/web/module/feed',
    '/aweme/v1/web/follow/feed',
    '/aweme/v1/web/familiar/feed',
  ];

  function isTargetApi(url) {
    return typeof url === 'string' && VIDEO_APIS.some((p) => url.includes(p));
  }

  function isFeedApi(url) {
    return typeof url === 'string' && FEED_ONLY_APIS.some((p) => url.includes(p));
  }

  function scoreGear(b) {
    const isH266 = b.is_h266 === 1 || b.isH266 === 1 || /h266|vvc/i.test(b.codec_type || '');
    if (isH266) return -1; // Chrome doesn't natively decode H.266/VVC
    const isH265 = b.is_h265 === 1 || b.isH265 === 1 || /265|hevc|hvc1/i.test(b.codec_type || '');
    if (isH265 && !supportsHevc) return -1;

    const pa = b.play_addr || {};
    const w = pa.width || b.width || 0;
    const h = pa.height || b.height || 0;
    const shortSide = Math.min(w, h) || 0;
    const longSide = Math.max(w, h) || 0;
    const pixels = w * h;
    const fps = b.FPS || b.fps || 30;
    const br = b.bit_rate || b.bitRate || 0;

    // HEVC delivers ~1.38x perceptual quality per bit vs H.264
    const effBr = br * (isH265 ? 1.38 : 1.0);

    // Resolution tier (4K > 2K > 1080p > 720p > 540p)
    let resTier = 1;
    if (shortSide >= 2000 || longSide >= 3800) resTier = 5;
    else if (shortSide >= 1400 || longSide >= 2500) resTier = 4;
    else if (shortSide >= 1000 || longSide >= 1900) resTier = 3;
    else if (shortSide >= 700 || longSide >= 1200) resTier = 2;

    // Combine: resolution tier dominates, then high fps (>=50), then effective bitrate, then pixels
    const fpsBonus = fps >= 50 ? 2_500_000 : 0;
    return resTier * 100_000_000 + fpsBonus + effBr + pixels / 1000;
  }

  function optimizeAweme(aw) {
    if (!aw || typeof aw !== 'object') return;
    const vid = aw.video;
    if (!vid || typeof vid !== 'object') return;

    if (cfg.maxQuality) {
      // A. Video bit_rate: pick the absolute best tier and prune lower tiers
      if (Array.isArray(vid.bit_rate) && vid.bit_rate.length > 0) {
        const scored = vid.bit_rate
          .map((b) => ({ b, score: scoreGear(b) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);

        if (scored.length > 0) {
          const best = scored[0].b;
          const bestFormat = best.format || best.video_format || '';
          // Keep best + best of alternate format (e.g., both dash & mp4 of the top tier) so xgplayer never fails
          const kept = [best];
          for (let i = 1; i < scored.length; i++) {
            const cand = scored[i].b;
            const fmt = cand.format || cand.video_format || '';
            const sameTier = Math.abs(scored[0].score - scored[i].score) < 50_000_000;
            if (sameTier && fmt !== bestFormat && kept.length < 2) {
              kept.push(cand);
              break;
            }
          }
          vid.bit_rate = kept;

          // Sync fallback play_addr fields to best compatible stream
          if (best.play_addr?.url_list?.length) {
            if (best.is_h265 === 1) {
              vid.play_addr_265 = best.play_addr;
            }
            vid.play_addr = best.play_addr;
          }
          stats.hijackedVideos++;
        }
      }

      // B. Audio bit_rate_audio: force highest bitrate (128k AAC-LC), drop 42k/48k/64k
      if (Array.isArray(vid.bit_rate_audio) && vid.bit_rate_audio.length > 1) {
        const sortedAudio = [...vid.bit_rate_audio].sort((a, b) => {
          const ba = a?.audio_meta?.bitrate || a?.bit_rate || 0;
          const bb = b?.audio_meta?.bitrate || b?.bit_rate || 0;
          return bb - ba;
        });
        vid.bit_rate_audio = [sortedAudio[0]];
      }
    }
  }

  function processApiJson(url, data) {
    if (!data || typeof data !== 'object') return data;

    if (Array.isArray(data.aweme_list)) {
      if (cfg.filterLiveAds && isFeedApi(url)) {
        const kept = [];
        for (const aw of data.aweme_list) {
          const isLive = !!(aw?.cell_room || aw?.aweme_type === 101);
          const isAd = !!(aw?.is_ads || aw?.ad_aweme_source || aw?.raw_ad_data);
          if (isLive) {
            stats.filteredLives++;
            continue;
          }
          if (isAd) {
            stats.filteredAds++;
            continue;
          }
          kept.push(aw);
        }
        // Safety: never return empty list if every item was filtered
        if (kept.length > 0) {
          data.aweme_list = kept;
        }
      }
      for (const aw of data.aweme_list) {
        optimizeAweme(aw);
      }
    }

    if (data.aweme_detail) {
      optimizeAweme(data.aweme_detail);
    }

    if (Array.isArray(data.data)) {
      for (const item of data.data) {
        if (item?.aweme_info) optimizeAweme(item.aweme_info);
      }
    }

    return data;
  }

  // Hook fetch
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
    if (cfg.blockPcdn && reqUrl.includes('ndcpp.com')) {
      return new Response(JSON.stringify({ Result: { status: 0, nodes: [], multi_nodes: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    const res = await origFetch.apply(this, args);
    if (!isTargetApi(reqUrl)) return res;

    try {
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('json')) return res;
      const cloned = res.clone();
      const text = await cloned.text();
      if (!text || text[0] !== '{') return res;
      const json = JSON.parse(text);
      const modified = processApiJson(reqUrl, json);
      const newBody = JSON.stringify(modified);
      const headers = new Headers(res.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      reportStats();
      return new Response(newBody, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    } catch {
      return res;
    }
  };

  // Hook XMLHttpRequest (Douyin uses XHR for many /aweme/v1/web/* calls!)
  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  const respTextDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
  const respDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response');

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__dybUrl = typeof url === 'string' ? url : String(url || '');
    return origXhrOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    const url = this.__dybUrl || '';
    if (isTargetApi(url)) {
      this.__dybTarget = true;
      this.__dybPatched = false;
      this.__dybCache = null;
    }
    return origXhrSend.apply(this, args);
  };

  function getPatchedXhrText(xhr) {
    if (xhr.__dybPatched) return xhr.__dybCache;
    const raw = respTextDesc.get.call(xhr);
    xhr.__dybPatched = true;
    xhr.__dybCache = raw;
    if (!raw || typeof raw !== 'string' || raw[0] !== '{') return raw;
    try {
      const json = JSON.parse(raw);
      const modified = processApiJson(xhr.__dybUrl, json);
      xhr.__dybCache = JSON.stringify(modified);
      reportStats();
    } catch {
      // keep raw
    }
    return xhr.__dybCache;
  }

  if (respTextDesc?.get) {
    Object.defineProperty(XMLHttpRequest.prototype, 'responseText', {
      configurable: true,
      get() {
        if (this.__dybTarget && this.readyState === 4) {
          return getPatchedXhrText(this);
        }
        return respTextDesc.get.call(this);
      },
    });
  }

  if (respDesc?.get) {
    Object.defineProperty(XMLHttpRequest.prototype, 'response', {
      configurable: true,
      get() {
        if (this.__dybTarget && this.readyState === 4) {
          const rtype = this.responseType;
          if (!rtype || rtype === 'text') {
            return getPatchedXhrText(this);
          }
          if (rtype === 'json') {
            if (!this.__dybJsonPatched) {
              const rawObj = respDesc.get.call(this);
              this.__dybJsonPatched = true;
              this.__dybJsonCache = rawObj ? processApiJson(this.__dybUrl, rawObj) : rawObj;
              reportStats();
            }
            return this.__dybJsonCache;
          }
        }
        return respDesc.get.call(this);
      },
    });
  }

  // 5. Real-time telemetry via PerformanceObserver + active <video> monitor
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const name = entry.name || '';
        if (!name.includes('douyinvod.com')) continue;
        try {
          const u = new URL(name);
          const br = parseInt(u.searchParams.get('br') || '0', 10);
          stats.cdnHost = u.hostname;
          if (u.pathname.includes('media-audio')) {
            if (br > 0) stats.audioKbps = br;
          } else {
            if (br > 0) stats.videoKbps = br;
            if (u.pathname.includes('hvc1')) stats.codec = 'H.265';
            else if (u.pathname.includes('avc1')) stats.codec = 'H.264';
            else if (u.pathname.includes('av01')) stats.codec = 'AV1';
          }
        } catch {
          // ignore
        }
      }
    });
    po.observe({ type: 'resource', buffered: true });
  } catch {
    // ignore
  }

  setInterval(() => {
    const vids = Array.from(document.querySelectorAll('video'));
    const active =
      vids.find((v) => !v.paused && v.videoWidth > 0) ||
      vids.find((v) => v.videoWidth > 0 && v.getBoundingClientRect().width > 100);
    if (active) {
      stats.videoRes = `${active.videoWidth}×${active.videoHeight}`;
      // Read exact locked gear/codec/fps from React fiber if available
      try {
        let el = active;
        for (let d = 0; d < 6 && el; d++) {
          const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
          if (fk) {
            let f = el[fk];
            for (let s = 0; s < 25 && f; s++) {
              const p = f.memoizedProps || {};
              const vid = (p.awemeInfo || p.data || {}).video || p.video;
              const best = vid?.bitRateList?.[0];
              if (best) {
                stats.codec = best.isH265 ? 'H.265' : 'H.264';
                stats.gear = best.fps >= 50 ? `${best.fps}fps` : (best.gearName || '');
                if (best.realBitrate || best.bitRate) {
                  stats.videoKbps = Math.round((best.realBitrate || best.bitRate) / 1000);
                }
                break;
              }
              f = f.return;
            }
            break;
          }
          el = el.parentElement;
        }
      } catch {
        // ignore
      }
    }
    reportStats();
  }, 1500);
})();
