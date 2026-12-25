// Runs ONLY on video watch pages (/video/*, /bangumi/play/*, /list/*).
// Strips disguised PCDN domains (solseed.cn, mountaintoys.cn, mcdn, lcdn, etc.)
// and prioritizes genuine official *.bilivideo.com UPOS streams.
(() => {
  if (window.__BILIBOOST_VIDEO_CDN__) return;
  window.__BILIBOOST_VIDEO_CDN__ = true;

  const CFG_KEY = '__biliboost_v1__';
  const DEFAULT_CFG = {
    cdnMode: 'auto',
    blockAv1: true,
  };

  const CDN_HOSTS = {
    ali: 'upos-sz-mirrorali.bilivideo.com',
    cos: 'upos-sz-mirrorcos.bilivideo.com',
    hw: 'upos-sz-mirrorhw.bilivideo.com',
    estgoss: 'upos-sz-estgoss.bilivideo.com',
    estgcos: 'upos-sz-estgcos.bilivideo.com',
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
  const stats = {
    activeHost: '',
    hostTag: '',
    hostLevel: 'neutral',
    pcdnReplaced: 0,
  };

  function reportStats() {
    window.postMessage({ source: 'BILIBOOST_VIDEO', type: 'STATS', stats: { ...stats } }, '*');
  }

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === 'BILIBOOST_BRIDGE' && e.data?.type === 'CONFIG') {
      cfg = { ...DEFAULT_CFG, ...e.data.config };
    }
  });

  function isPcdnHost(host) {
    if (!host) return false;
    const h = host.toLowerCase();
    if (
      h.includes('mcdn.') ||
      h.includes('pcdn') ||
      h.includes('lcdn') ||
      h.includes('szbdyd.com') ||
      h.includes('mountaintoys.cn') ||
      h.includes('solseed.cn') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(h)
    ) {
      return true;
    }
    return !h.endsWith('.bilivideo.com');
  }

  function isUposHost(host) {
    if (!host) return false;
    const h = host.toLowerCase();
    return h.endsWith('.bilivideo.com') && h.startsWith('upos-') && !h.includes('lcdn');
  }

  function classifyHost(host) {
    if (!host) return { tag: '未播放', level: 'neutral' };
    if (isPcdnHost(host)) return { tag: 'PCDN (可能限速)', level: 'warn' };
    if (isUposHost(host)) return { tag: '官方 UPOS', level: 'good' };
    return { tag: 'B站官方 CDN', level: 'good' };
  }

  function safeUrl(u) {
    try {
      return new URL(u);
    } catch {
      return null;
    }
  }

  function swapHost(url, targetHost) {
    const parsed = safeUrl(url);
    if (!parsed || parsed.pathname.includes('/v1/resource/')) return null;
    parsed.hostname = targetHost;
    parsed.port = '';
    return parsed.toString();
  }

  function optimizeStream(item, fallbackOfficialHost) {
    if (!item || typeof item !== 'object' || cfg.cdnMode === 'origin') return item;

    const all = [];
    const primary = item.baseUrl || item.base_url;
    if (primary) all.push(primary);
    for (const b of item.backupUrl || item.backup_url || []) {
      if (b && !all.includes(b)) all.push(b);
    }
    if (all.length === 0) return item;

    const upos = [];
    const official = [];
    const pcdn = [];
    for (const u of all) {
      const host = safeUrl(u)?.hostname || '';
      if (isPcdnHost(host)) pcdn.push(u);
      else if (isUposHost(host)) upos.push(u);
      else official.push(u);
    }

    const clean = [...upos, ...official];
    const forcedHost = CDN_HOSTS[cfg.cdnMode];
    let ordered;

    if (forcedHost) {
      const rewritten = [];
      for (const u of clean.length ? clean : all) {
        const sw = swapHost(u, forcedHost);
        if (sw && !rewritten.includes(sw)) rewritten.push(sw);
      }
      ordered = [...rewritten, ...clean, ...pcdn];
    } else if (clean.length === 0 && fallbackOfficialHost) {
      // Auto mode fallback: when every URL for this stream (e.g. HEVC) is PCDN,
      // synthesize an official UPOS/CDN candidate at the front and keep PCDN as backup.
      const rewritten = [];
      for (const u of pcdn) {
        const sw = swapHost(u, fallbackOfficialHost);
        if (sw && !rewritten.includes(sw)) rewritten.push(sw);
      }
      ordered = [...rewritten, ...pcdn];
    } else {
      ordered = [...clean, ...pcdn];
    }

    if (ordered.length > 0) {
      const oldHost = safeUrl(primary)?.hostname || '';
      const newHost = safeUrl(ordered[0])?.hostname || '';
      if (oldHost && newHost && oldHost !== newHost) {
        stats.pcdnReplaced++;
      }
      if ('baseUrl' in item) item.baseUrl = ordered[0];
      if ('base_url' in item) item.base_url = ordered[0];
      if ('backupUrl' in item) item.backupUrl = ordered.slice(1);
      if ('backup_url' in item) item.backup_url = ordered.slice(1);
    }
    return item;
  }

  function pickFallbackOfficialHost(dash) {
    let firstOfficial = '';
    const lists = [dash?.video, dash?.audio];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const urls = [
          item?.baseUrl || item?.base_url,
          ...(item?.backupUrl || item?.backup_url || []),
        ];
        for (const u of urls) {
          const host = safeUrl(u)?.hostname || '';
          if (!host || isPcdnHost(host)) continue;
          if (isUposHost(host)) return host;
          if (!firstOfficial) firstOfficial = host;
        }
      }
    }
    return firstOfficial || CDN_HOSTS.cos;
  }

  function updateActiveHost(host) {
    if (!host || host === stats.activeHost) return;
    stats.activeHost = host;
    const info = classifyHost(host);
    stats.hostTag = info.tag;
    stats.hostLevel = info.level;
    reportStats();
  }

  // Observe real .m4s media fetches so the popup reflects the actual streaming host
  // (e.g. HEVC vs H.264) rather than assuming dash.video[0].
  try {
    if (typeof PerformanceObserver === 'function') {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const name = entry?.name || '';
          if (!name.includes('.m4s')) continue;
          const host = safeUrl(name)?.hostname || '';
          if (host) updateActiveHost(host);
        }
      });
      po.observe({ type: 'resource', buffered: true });
    }
  } catch {
    // ignore
  }

  function processPlayInfo(payload) {
    if (!payload || typeof payload !== 'object') return payload;
    const data = payload.data || payload.result || payload;
    const dash = data?.dash || data?.video_info?.dash;
    if (!dash) return payload;

    if (cfg.blockAv1 && Array.isArray(dash.video) && dash.video.length > 1) {
      const nonAv1Ids = new Set(dash.video.filter((v) => v.codecid !== 13).map((v) => v.id));
      dash.video = dash.video.filter((v) => v.codecid !== 13 || !nonAv1Ids.has(v.id));
    }

    const fallbackOfficialHost = pickFallbackOfficialHost(dash);

    if (Array.isArray(dash.video)) {
      dash.video.forEach((item) => optimizeStream(item, fallbackOfficialHost));
      if (!stats.activeHost) {
        const firstUrl = dash.video[0]?.baseUrl || dash.video[0]?.base_url;
        const host = safeUrl(firstUrl)?.hostname || '';
        if (host) {
          stats.activeHost = host;
          const info = classifyHost(host);
          stats.hostTag = info.tag;
          stats.hostLevel = info.level;
        }
      }
    }

    if (Array.isArray(dash.audio)) {
      dash.audio.forEach((item) => optimizeStream(item, fallbackOfficialHost));
    }

    reportStats();
    return payload;
  }

  let internalPlayInfo;
  try {
    if (window.__playinfo__) {
      internalPlayInfo = processPlayInfo(window.__playinfo__);
    }
    Object.defineProperty(window, '__playinfo__', {
      configurable: true,
      enumerable: true,
      get() {
        return internalPlayInfo;
      },
      set(val) {
        internalPlayInfo = processPlayInfo(val);
      },
    });
  } catch {
    // ignore
  }

  function isPlayUrl(url) {
    if (typeof url !== 'string') return false;
    return (
      url.includes('/x/player/wbi/playurl') ||
      url.includes('/x/player/playurl') ||
      url.includes('/pgc/player/web/v2/playurl') ||
      url.includes('/pgc/player/web/playurl')
    );
  }

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = async function (input) {
      const url = typeof input === 'string' ? input : input?.url || '';
      const resp = await nativeFetch.apply(this, arguments);
      if (isPlayUrl(url)) {
        try {
          const json = await resp.clone().json();
          const modified = processPlayInfo(json);
          return new Response(JSON.stringify(modified), {
            status: resp.status,
            statusText: resp.statusText,
            headers: resp.headers,
          });
        } catch {
          return resp;
        }
      }
      return resp;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (_m, url) {
    this.__bbUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (isPlayUrl(this.__bbUrl)) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState === 4 && this.status === 200) {
          try {
            const json = JSON.parse(this.responseText);
            const modified = processPlayInfo(json);
            const str = JSON.stringify(modified);
            Object.defineProperty(this, 'responseText', { value: str, configurable: true });
            Object.defineProperty(this, 'response', {
              value: this.responseType === 'json' ? modified : str,
              configurable: true,
            });
          } catch {
            // ignore
          }
        }
      });
    }
    return origSend.apply(this, arguments);
  };
})();
