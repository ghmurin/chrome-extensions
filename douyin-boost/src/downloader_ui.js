// Identify media in the player and hand it off to Flux or Chrome.
(() => {
  if (window.__DOUYINBOOST_DL_UI__) return;
  window.__DOUYINBOOST_DL_UI__ = true;

  const AUTO_DL_KEY = '__douyinboost_dl_auto_largest__';
  let autoDownloadLargest = localStorage.getItem(AUTO_DL_KEY) !== '0'; // default ON: auto-download largest video

  let reqSeq = 1;
  const pendingReqs = new Map();
  const activeJobListeners = new Map();
  const recentSubmissions = new Map();
  const probeCache = new Map(); // aweme_id -> probeResult

  let openPanel = null;
  let openAnchor = null;


  function sendBridgeRequest(action, payload) {
    return new Promise((resolve) => {
      const reqId = `dl_${Date.now()}_${reqSeq++}`;
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        resolve({ ok: false, error: '请求超时' });
      }, 30000);
      pendingReqs.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      window.postMessage(
        { source: 'DOUYINBOOST_MAIN', type: 'DL_REQUEST', reqId, action, payload },
        '*'
      );
    });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.source !== 'DOUYINBOOST_BRIDGE') return;
    if (e.data.type === 'DL_RESPONSE') {
      const cb = pendingReqs.get(e.data.reqId);
      if (cb) {
        pendingReqs.delete(e.data.reqId);
        cb(e.data.result);
      }
    } else if (e.data.type === 'DL_EVENT') {
      const ev = e.data.event;
      if (!ev?.jobId) return;
      if (['error','cancelled'].includes(ev.status)) {
        for (const [key,id] of recentSubmissions) if (id === ev.jobId) recentSubmissions.delete(key);
      }
      const fn = activeJobListeners.get(ev.jobId);
      if (fn) fn(ev);
      if (ev.status === 'done' || ev.status === 'error' || ev.status === 'cancelled') {
        activeJobListeners.delete(ev.jobId);
      }
    }
  });

  function formatBytes(n) {
    const v = Number(n || 0);
    if (!v || v <= 0) return '未知大小';
    if (v >= 1024 * 1024 * 1024) return `${(v / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`;
    if (v >= 1024) return `${(v / 1024).toFixed(0)} KB`;
    return `${v} B`;
  }

  function formatBitrate(bps) {
    const v = Number(bps || 0);
    if (v <= 0) return '';
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} Mbps`;
    return `${Math.round(v / 1000)} kbps`;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildFilename(aweme, tag, ext = 'mp4') {
    const author = (aweme.author || 'douyin').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim();
    const title = (aweme.desc || aweme.aweme_id || 'video')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
    const suffix = tag ? ` [${tag}]` : '';
    return `${author} - ${title}${suffix}.${ext}`;
  }

  function closePanel() {
    if (openPanel) {
      activeJobListeners.clear();
      openPanel.remove();
      openPanel = null;
      openAnchor = null;
    }
  }

  document.addEventListener(
    'mousedown',
    (e) => {
      if (!openPanel) return;
      if (openPanel.contains(e.target) || (openAnchor && openAnchor.contains(e.target))) return;
      closePanel();
    },
    true
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openPanel) closePanel();
  });

  function positionPanel(panel, anchor) {
    const rect = anchor.getBoundingClientRect();
    const pw = 330;
    const ph = panel.offsetHeight || 280;
    let left = rect.right - pw + 18;
    if (left < 12) left = 12;
    if (left + pw > window.innerWidth - 12) left = window.innerWidth - pw - 12;
    let top = rect.top - ph - 12;
    if (top < 12) top = rect.bottom + 10;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }

  async function openDownloadPanel(anchorEl) {
    if (openPanel && openAnchor === anchorEl) {
      closePanel();
      return;
    }
    closePanel();

    const api = window.__DOUYINBOOST__;
    const aweme = api?.getAwemeForPlayer?.(anchorEl);

    const panel = document.createElement('div');
    panel.className = 'douyinboost-dl-panel';
    panel.addEventListener('click', (e) => e.stopPropagation());
    panel.addEventListener('mousedown', (e) => e.stopPropagation());
    panel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

    if (!aweme || (!aweme.tracks?.length && !aweme.images?.length && !aweme.uri)) {
      panel.innerHTML = `
        <div class="dyb-dl-head">
          <div class="dyb-dl-title">DouyinBoost · 选择资源</div>
          <button class="dyb-dl-close" title="关闭">✕</button>
        </div>
        <div class="dyb-dl-empty">未捕获到当前作品信息，请稍等视频加载完成或刷新页面后重试。</div>
      `;
      panel.querySelector('.dyb-dl-close').addEventListener('click', closePanel);
      document.body.appendChild(panel);
      positionPanel(panel, anchorEl);
      openPanel = panel;
      openAnchor = anchorEl;
      return;
    }

    const titleText = aweme.desc || `作品 ${aweme.aweme_id}`;
    const authorText = aweme.author ? `@${aweme.author}` : `ID: ${aweme.aweme_id}`;

    panel.innerHTML = `
      <div class="dyb-dl-head">
        <div class="dyb-dl-meta">
          <div class="dyb-dl-title" title="${esc(titleText)}">${esc(titleText)}</div>
          <div class="dyb-dl-sub">${esc(authorText)}</div>
        </div>
        <button class="dyb-dl-close" title="关闭">✕</button>
      </div>
      <div class="dyb-route" role="status">正在确认下载方式…</div>
      <div class="dyb-selection">
        <label class="dyb-auto-toggle" title="开启后，点击播放器入口会自动提交体积最大的视频版本">
          <input type="checkbox" class="dyb-auto-chk" ${autoDownloadLargest ? 'checked' : ''} />
          <span>自动发送最大版本</span>
        </label>
      </div>
      <div class="dyb-dl-body"></div>
      <div class="dyb-receipt" role="status"></div>
    `;

    panel.querySelector('.dyb-dl-close').addEventListener('click', closePanel);
    panel.querySelector('.dyb-auto-chk')?.addEventListener('change', (e) => {
      autoDownloadLargest = Boolean(e.target.checked);
      localStorage.setItem(AUTO_DL_KEY, autoDownloadLargest ? '1' : '0');
    });
    document.body.appendChild(panel);
    openPanel = panel;
    openAnchor = anchorEl;

    const bodyEl = panel.querySelector('.dyb-dl-body');
    const receipt = panel.querySelector('.dyb-receipt');
    const route = panel.querySelector('.dyb-route');
    const connection = await sendBridgeRequest('CHECK_FLUX');
    if (openPanel !== panel) return;
    if (!connection || (!connection.ok && connection.error)) {
      route.textContent = connection?.error || '无法检查流汐，请刷新页面';
      positionPanel(panel, anchorEl);
      return;
    }
    const viaFlux = connection.ok;
    const needsGrant = viaFlux && connection.needsGrant;
    if (needsGrant && (aweme.tracks?.length || aweme.uri)) {
      route.textContent = '流汐已连接 · 请在流汐中授权直写目录后重新打开选源面板';
      positionPanel(panel, anchorEl);
      return;
    }
    const action = viaFlux ? '发送到流汐' : '用 Chrome 下载';
    route.dataset.flux = String(viaFlux);
    route.innerHTML = viaFlux
      ? '<b>DouyinBoost 选源　→　流汐下载</b><span>在流汐面板查看进度、暂停或取消</span>'
      : '<b>流汐未连接　→　Chrome 原生下载</b><span>在 Chrome 下载记录中管理任务</span>';
    const sent = new Map();
    function setAction(key, status) {
      if (status) sent.set(key, status);
      else sent.delete(key);
      const button = bodyEl.querySelector(`[data-action="dl-${key}"]`);
      if (!button) return;
      button.disabled = Boolean(status);
      button.querySelector('.dyb-track-go').textContent = status || action;
    }
    let panelJob;
    function notify(text) {
      if (openPanel !== panel) return;
      receipt.textContent = text;
      positionPanel(panel, anchorEl);
    }

    function startTrackDownload(track, labelTag, ext = 'mp4') {
      if (!track?.urls?.length) return;
      const key = labelTag === '原片' ? 'original' : labelTag === '音频' ? 'audio' : 'highest';
      if (sent.has(key)) return;
      setAction(key, '发送中…');
      const jobId = crypto.randomUUID();
      const submissionKey = aweme.aweme_id && aweme.aweme_id + ':' + key;
      if (submissionKey) {
        recentSubmissions.set(submissionKey, jobId);
        setTimeout(() => {
          if (recentSubmissions.get(submissionKey) === jobId) recentSubmissions.delete(submissionKey);
        }, 60000);
      }
      panelJob = jobId;
      const resTag = track.quality && track.quality !== '未知' ? track.quality : labelTag;
      const codecTag = track.codec && track.codec !== '未知' ? `_${track.codec}` : '';
      const filename = buildFilename(aweme, `${resTag}${codecTag}`, ext);
      notify(viaFlux ? '正在发送到流汐…' : '正在提交给 Chrome…');
      let acknowledged = false;
      activeJobListeners.set(jobId, (ev) => {
        if (openPanel !== panel) return;
        if (['error', 'cancelled'].includes(ev.status)) setAction(key, null);
        else if (ev.status === 'done') setAction(key,'已保存');
        else if (!acknowledged) setAction(key, ev.viaFlux ? '已发送' : '已提交');
        if (panelJob !== jobId) return;
        const owner = ev.viaFlux ? '流汐' : 'Chrome 原生';
        if (ev.status === 'done') {
          notify(ev.viaFlux
            ? (ev.direct ? '✓ 流汐 · 已直写到指定目录' : '✓ 流汐 · 已保存到下载文件夹')
            : '✓ Chrome 原生 · 已保存到下载文件夹');
        } else if (ev.status === 'cancelled') {
          notify(owner + ' · 已取消');
        } else if (ev.status === 'error') {
          const detail = ev.viaFlux && ev.error === 'Failed to fetch'
            ? '无法读取资源，请检查流汐的网站访问权限或重新打开作品'
            : ev.error || '保存失败';
          notify(owner + ' · ' + detail);
        } else if (!acknowledged) {
          acknowledged = true;
          notify(ev.viaFlux ? '✓ 流汐已接收 · 可关闭此面板' : '✓ Chrome 已接收 · 可关闭此面板');
        }
      });
      sendBridgeRequest('START_DOWNLOAD', {
        jobId, resourceId: aweme.aweme_id ? String(aweme.aweme_id) + ':' + key : undefined, url: track.urls[0], fallbackUrls: track.urls.slice(1), filename,
      }).then(res => {
        if (!res?.ok && recentSubmissions.get(submissionKey)===jobId) recentSubmissions.delete(submissionKey);
        if (!activeJobListeners.has(jobId)) return;
        if (!res?.ok) {
          activeJobListeners.delete(jobId);
          setAction(key, null);
          if (panelJob === jobId) notify(res?.error || '提交失败，请检查下载器');
        } else if (!acknowledged) {
          activeJobListeners.get(jobId)({ viaFlux:res.viaFlux });
        }
      });
    }

    function renderTracks(probeData, isProbing) {
      const highest = probeData?.highest || null;
      const original = probeData?.original || null;
      const recommended = probeData?.recommended || 'highest';

      const cards = [];

      // 1. Original file candidate
      if (aweme.tracks?.length || aweme.uri) {
        if (isProbing) {
          cards.push(`
            <div class="dyb-track-card is-loading">
              <div class="dyb-track-info">
                <div class="dyb-track-name">原片探测 <span class="dyb-tag probing">MP4核验中…</span></div>
                <div class="dyb-track-detail">${autoDownloadLargest ? '正在比对大小，完成后自动提交' : '正在核对分辨率、编码和码率'}</div>
              </div>
            </div>
          `);
        } else if (original?.available && original.track) {
          const t = original.track;
          const isRec = recommended === 'original';
          const detailParts = [
            t.width && t.height ? `${t.width}×${t.height}` : t.quality,
            t.codec !== '未知' ? t.codec : '',
            formatBitrate(t.bitrate),
            formatBytes(t.size_bytes),
          ].filter(Boolean);
          cards.push(`
            <button class="dyb-track-card ${isRec ? 'is-rec' : ''}" data-action="dl-original">
              <div class="dyb-track-info">
                <div class="dyb-track-name">
                  原片候选
                  ${isRec ? '<span class="dyb-tag rec">推荐</span>' : '<span class="dyb-tag">原片</span>'}
                </div>
                <div class="dyb-track-detail">${esc(detailParts.join(' · '))}</div>
              </div>
              <span class="dyb-track-go">${action}</span>
            </button>
          `);
        } else if (original && !original.available) {
          cards.push(`
            <div class="dyb-track-card is-muted">
              <div class="dyb-track-info">
                <div class="dyb-track-name">原片探测 <span class="dyb-tag">不可用</span></div>
                <div class="dyb-track-detail">${esc(original.message || '当前作品无独立原片，已自动推荐最高画质')}</div>
              </div>
            </div>
          `);
        }
      }

      // 2. Highest platform track
      if (highest) {
        const isRec = !isProbing && recommended === 'highest';
        const detailParts = [
          highest.width && highest.height ? `${highest.width}×${highest.height}` : highest.quality,
          highest.fps >= 50 ? `${highest.fps}fps` : '',
          highest.codec !== '未知' ? highest.codec : '',
          formatBitrate(highest.bitrate),
          formatBytes(highest.size_bytes),
        ].filter(Boolean);
        const highestCard = `
          <button class="dyb-track-card ${isRec ? 'is-rec' : ''}" data-action="dl-highest">
            <div class="dyb-track-info">
              <div class="dyb-track-name">
                平台最高画质
                ${isRec ? '<span class="dyb-tag rec">推荐</span>' : ''}
              </div>
              <div class="dyb-track-detail">${esc(detailParts.join(' · '))}</div>
            </div>
            <span class="dyb-track-go">${action}</span>
          </button>
        `;
        if (isRec) {
          cards.unshift(highestCard);
        } else {
          cards.push(highestCard);
        }
      }

      // 3. Gallery watermark-free images (图文)
      if (aweme.is_gallery && aweme.images?.length) {
        cards.push(`
          <button class="dyb-track-card is-rec" data-action="dl-images">
            <div class="dyb-track-info">
              <div class="dyb-track-name">图文无水印原图 <span class="dyb-tag rec">${aweme.images.length} 张</span></div>
              <div class="dyb-track-detail">将整组图片提交给下载器</div>
            </div>
            <span class="dyb-track-go">${action}</span>
          </button>
        `);
      }

      // 4. Audio-only track
      if (aweme.audioUrl) {
        cards.push(`
          <button class="dyb-track-card" data-action="dl-audio">
            <div class="dyb-track-info">
              <div class="dyb-track-name">配乐 / 音轨</div>
              <div class="dyb-track-detail">提取原声音频文件</div>
            </div>
            <span class="dyb-track-go">${action}</span>
          </button>
        `);
      }

      if (!highest && !isProbing && !original?.available && aweme.tracks?.length) {
        cards.push('<div class="dyb-dl-empty">当前视频没有可用的媒体地址，请刷新作品后重试。</div>');
      }
      bodyEl.innerHTML = cards.join('');
      sent.forEach((status,key)=>setAction(key,status));
      positionPanel(panel, anchorEl);

      bodyEl.querySelector('[data-action="dl-original"]')?.addEventListener('click', () => {
        if (original?.track) startTrackDownload(original.track, '原片');
      });
      bodyEl.querySelector('[data-action="dl-highest"]')?.addEventListener('click', () => {
        if (highest) startTrackDownload(highest, '最高画质');
      });
      bodyEl.querySelector('[data-action="dl-audio"]')?.addEventListener('click', () => {
        const isM4a = aweme.audioUrl.includes('.m4a') || aweme.audioUrl.includes('media-audio');
        startTrackDownload(
          { urls: [aweme.audioUrl], quality: '音频', codec: '' },
          '音频',
          isM4a ? 'm4a' : 'mp3'
        );
      });
      bodyEl.querySelector('[data-action="dl-images"]')?.addEventListener('click', async () => {
        panelJob = 'images';
        setAction('images', '发送中…');
        const items = aweme.images.map((img, i) => ({
          url: img.url,
          filename: buildFilename(aweme, `图${String(i + 1).padStart(2, '0')}`, 'webp'),
        }));
        const res = await sendBridgeRequest('DOWNLOAD_BATCH_IMAGES', { items });
        setAction('images', res?.ok ? '已发送' : null);
        if (panelJob === 'images') notify(res?.ok ? `✓ ${res.viaFlux ? '流汐' : 'Chrome'}已接收 ${res.count} 张图片` : res?.error || '提交失败');
      });
    }

    function maybeAutoStartLargest(probeData) {
      if (!autoDownloadLargest || panelJob || openPanel !== panel) return;
      const bestTrack =
        probeData?.recommended === 'original' && probeData?.original?.available && probeData?.original?.track
          ? probeData.original.track
          : probeData?.highest || (probeData?.original?.available ? probeData.original.track : null);
      if (bestTrack?.urls?.length) {
        const label = bestTrack === probeData?.original?.track ? '原片' : '最高画质';
        const key = label === '原片' ? 'original' : 'highest';
        if (aweme.aweme_id && recentSubmissions.has(aweme.aweme_id + ':' + key)) {
          notify('刚刚已提交，未重复发送。如需再次下载，请手动选择。');
          return;
        }
        startTrackDownload(bestTrack, label);
      }
    }

    // Render immediately with highest track, then probe original + MP4 moov in background
    const canProbeVideo = Boolean(aweme.tracks?.length || aweme.uri);
    const cached = probeCache.get(aweme.aweme_id);
    const cachedProbe = cached?.expires > Date.now() && cached.data;
    if (cachedProbe) {
      renderTracks(cachedProbe, false);
      maybeAutoStartLargest(cachedProbe);
    } else {
      renderTracks({ highest: aweme.tracks?.[0] || null }, canProbeVideo);
      if (canProbeVideo) {
        const res = await sendBridgeRequest('PROBE_AWEME', aweme);
        if (res?.ok) {
          if (probeCache.size >= 30) probeCache.delete(probeCache.keys().next().value);
          probeCache.set(aweme.aweme_id, {data:res,expires:Date.now()+60000});
          if (openPanel === panel) {
            renderTracks(res, false);
            maybeAutoStartLargest(res);
          }
        } else if (openPanel === panel) {
          const fallback = {
            highest: aweme.tracks?.[0] || null,
            original: { available: false, message: res?.error || '探测失败' },
            recommended: 'highest',
          };
          renderTracks(fallback, false);
          maybeAutoStartLargest(fallback);
        }
      }
    }
  }

  function createDownloadIcon() {
    const icon = document.createElement('xg-icon');
    icon.className = 'xgplayer-icon douyinboost-dl-icon';
    icon.setAttribute('data-state', 'normal');
    icon.setAttribute('title', '选择资源 · 优先交给流汐');
    icon.addEventListener('mouseenter', async () => {
      const state = await sendBridgeRequest('CHECK_FLUX');
      const dest = state?.needsGrant ? '流汐待授权' : state?.ok ? '发送到流汐' : state?.error ? '检查下载设置' : '用 Chrome 下载';
      icon.title = autoDownloadLargest ? `自动选择最大版本 · ${dest}` : `选择资源 · ${dest}`;
    });
    icon.innerHTML = `
      <div class="xgplayer-icon-btn douyinboost-dl-btn" role="button" aria-label="选择资源并交给下载器">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 13V9a3 3 0 0 1 3-3h12m-4-4 4 4-4 4"></path>
          <path d="M4.5 17.5v1.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-1.5"></path>
        </svg>

      </div>
    `;
    icon.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openDownloadPanel(icon);
    });
    icon.addEventListener('mousedown', (e) => e.stopPropagation());
    return icon;
  }

  function injectIntoGrids() {
    const grids = document.querySelectorAll('xg-right-grid');
    for (const grid of grids) {
      if (grid.querySelector('.douyinboost-dl-icon')) continue;
      const icon = createDownloadIcon();
      // Place seamlessly right next to watch-later / playback-setting (倍速)
      const anchor =
        grid.querySelector('.xgplayer-watch-later') ||
        grid.querySelector('.xgplayer-playback-setting') ||
        grid.querySelector('.xgplayer-pip');
      if (anchor && anchor.parentElement === grid) {
        grid.insertBefore(icon, anchor);
      } else {
        grid.appendChild(icon);
      }
    }
  }

  // Watch DOM for dynamically mounted xgplayer instances as user scrolls feed
  let rafScheduled = false;
  function scheduleInject() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      injectIntoGrids();
    });
  }

  const mo = new MutationObserver(scheduleInject);
  const startObserver = () => {
    injectIntoGrids();
    if (document.body) {
      mo.observe(document.body, { childList: true, subtree: true });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
  setInterval(injectIntoGrids, 2000);
})();
