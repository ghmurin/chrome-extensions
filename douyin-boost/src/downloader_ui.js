// DouyinBoost Native Player Download Icon + Original Probe & Multi-Threaded Downloader UI
(() => {
  if (window.__DOUYINBOOST_DL_UI__) return;
  window.__DOUYINBOOST_DL_UI__ = true;

  const THREADS_KEY = '__douyinboost_dl_threads__';
  const AUTO_DL_KEY = '__douyinboost_dl_auto_largest__';
  let selectedThreads = Number(localStorage.getItem(THREADS_KEY) || '8');
  if (![4, 8, 16].includes(selectedThreads)) selectedThreads = 8;
  let autoDownloadLargest = localStorage.getItem(AUTO_DL_KEY) !== '0'; // default ON: auto-download largest video

  let reqSeq = 1;
  const pendingReqs = new Map();
  const activeJobListeners = new Map();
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
      const fn = activeJobListeners.get(ev.jobId);
      if (fn) fn(ev);
      if (ev.status === 'done' || ev.status === 'error' || ev.status === 'cancelled') {
        activeJobListeners.delete(ev.jobId);
        updateAllIconStates(activeJobListeners.size > 0);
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

  function formatSpeed(bps) {
    const v = Number(bps || 0);
    if (v <= 0) return '--';
    if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(2)} MB/s`;
    return `${(v / 1024).toFixed(0)} KB/s`;
  }

  function formatBitrate(bps) {
    const v = Number(bps || 0);
    if (v <= 0) return '';
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} Mbps`;
    return `${Math.round(v / 1000)} kbps`;
  }

  function formatEta(sec) {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    if (s <= 0) return '';
    if (s < 60) return `剩余 ${s}s`;
    return `剩余 ${Math.floor(s / 60)}m${s % 60}s`;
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

  function updateAllIconStates(downloading) {
    document.querySelectorAll('.douyinboost-dl-icon').forEach((el) => {
      el.classList.toggle('is-downloading', downloading);
    });
  }

  function closePanel() {
    if (openPanel) {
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
          <div class="dyb-dl-title">极速原片下载</div>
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
      <div class="dyb-dl-threads">
        <label class="dyb-auto-toggle" title="探测完成后自动下载体积最大的视频版本">
          <input type="checkbox" class="dyb-auto-chk" ${autoDownloadLargest ? 'checked' : ''} />
          <span>默认下载最大</span>
        </label>
        <div class="dyb-thread-pills">
          ${[4, 8, 16]
            .map(
              (n) =>
                `<button class="dyb-pill ${selectedThreads === n ? 'active' : ''}" data-threads="${n}">${n}线程</button>`
            )
            .join('')}
        </div>
      </div>
      <div class="dyb-dl-body"></div>
      <div class="dyb-dl-progress" style="display:none"></div>
    `;

    panel.querySelector('.dyb-dl-close').addEventListener('click', closePanel);
    panel.querySelector('.dyb-auto-chk')?.addEventListener('change', (e) => {
      autoDownloadLargest = Boolean(e.target.checked);
      localStorage.setItem(AUTO_DL_KEY, autoDownloadLargest ? '1' : '0');
    });
    panel.querySelectorAll('.dyb-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedThreads = Number(btn.dataset.threads);
        localStorage.setItem(THREADS_KEY, String(selectedThreads));
        panel.querySelectorAll('.dyb-pill').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    document.body.appendChild(panel);
    openPanel = panel;
    openAnchor = anchorEl;

    const bodyEl = panel.querySelector('.dyb-dl-body');
    const progEl = panel.querySelector('.dyb-dl-progress');

    let panelJob;
    function startTrackDownload(track, labelTag, ext = 'mp4', mimeType = 'video/mp4') {
      if (!track?.urls?.length) return;
      const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      panelJob = jobId;
      updateAllIconStates(true);

      const resTag = track.quality && track.quality !== '未知' ? track.quality : labelTag;
      const codecTag = track.codec && track.codec !== '未知' ? `_${track.codec}` : '';
      const filename = buildFilename(aweme, `${resTag}${codecTag}`, ext);

      progEl.style.display = 'block';
      progEl.innerHTML = `
        <div class="dyb-prog-top">
          <span class="dyb-prog-status">正在提交下载…</span>
          <button class="dyb-prog-cancel">取消</button>
        </div>
        <div class="dyb-prog-bar"><div class="dyb-prog-fill" style="width:0%"></div></div>
        <div class="dyb-prog-meta">优先使用流汐</div>
      `;
      positionPanel(panel, anchorEl);

      const cancelBtn = progEl.querySelector('.dyb-prog-cancel');
      cancelBtn.addEventListener('click', () => {
        sendBridgeRequest('CANCEL_DOWNLOAD', { jobId });
      });

      activeJobListeners.set(jobId, (ev) => {
        if (panelJob !== jobId || !document.body.contains(progEl)) return;
        const fill = progEl.querySelector('.dyb-prog-fill');
        const statusEl = progEl.querySelector('.dyb-prog-status');
        const metaEl = progEl.querySelector('.dyb-prog-meta');

        if (['queued','probing','native'].includes(ev.status)) {
          statusEl.textContent = {queued:'流汐 · 排队中',probing:'流汐 · 正在检查资源',native:'流汐未连接 · Chrome 原生下载'}[ev.status];
          metaEl.textContent = '可在下载面板查看';
        } else if (ev.status === 'downloading') {
          fill.style.width = `${ev.percent || 0}%`;
          statusEl.textContent = `流汐 · 下载中 ${ev.percent || 0}% · ${formatSpeed(ev.speedBps)}`;
          metaEl.textContent = `${formatBytes(ev.downloaded)} / ${formatBytes(ev.total)} · ${ev.threads}线程 ${formatEta(ev.etaSec)}`;
        } else if (ev.status === 'paused') {
          statusEl.textContent = '已暂停 · 在流汐面板继续';
        } else if (ev.status === 'saving') {
          fill.style.width = '99%';
          statusEl.textContent = '正在保存到下载目录…';
          metaEl.textContent = `平均速度 ${formatSpeed(ev.speedBps)}`;
        } else if (ev.status === 'done') {
          fill.style.width = '100%';
          fill.classList.add('is-done');
          statusEl.textContent = ev.viaFlux
            ? (ev.direct ? '✓ 流汐 · 已直写到指定目录' : '✓ 流汐 · 已保存到下载文件夹')
            : '✓ Chrome 原生 · 已保存到下载文件夹';
          metaEl.textContent = formatBytes(ev.total);
          cancelBtn.style.display = 'none';
        } else if (ev.status === 'cancelled') {
          statusEl.textContent = '已取消下载';
          metaEl.textContent = '';
          cancelBtn.style.display = 'none';
        } else if (ev.status === 'error') {
          statusEl.textContent = '下载失败';
          metaEl.textContent = ev.error || '请重试';
          cancelBtn.style.display = 'none';
        }
      });

      sendBridgeRequest('START_DOWNLOAD', {
        jobId,
        url: track.urls[0],
        fallbackUrls: track.urls.slice(1),
        filename,
        threads: selectedThreads,
        mimeType,
      }).then(res => {
        if (res?.ok) return;
        activeJobListeners.get(jobId)?.({status:'error',error:res?.error});
        activeJobListeners.delete(jobId);
        updateAllIconStates(activeJobListeners.size > 0);
      });
    }

    function renderTracks(probeData, isProbing) {
      const highest = probeData?.highest || aweme.tracks?.[0] || null;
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
                <div class="dyb-track-detail">${autoDownloadLargest ? '正在比对体积，探测完成后自动下载最大版本' : '正在探测 /aweme/v1/play/ 原始画质与真实码率'}</div>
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
                  原片无水印
                  ${isRec ? '<span class="dyb-tag rec">最大 · 推荐</span>' : '<span class="dyb-tag">原片</span>'}
                </div>
                <div class="dyb-track-detail">${esc(detailParts.join(' · '))}</div>
              </div>
              <span class="dyb-track-go">下载</span>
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
                ${isRec ? '<span class="dyb-tag rec">最大 · 推荐</span>' : '<span class="dyb-tag">满血版</span>'}
              </div>
              <div class="dyb-track-detail">${esc(detailParts.join(' · '))}</div>
            </div>
            <span class="dyb-track-go">下载</span>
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
              <div class="dyb-track-detail">一键批量保存全部高清无水印原图</div>
            </div>
            <span class="dyb-track-go">全部下载</span>
          </button>
        `);
      }

      // 4. Audio-only track
      if (aweme.audioUrl) {
        cards.push(`
          <button class="dyb-track-card" data-action="dl-audio">
            <div class="dyb-track-info">
              <div class="dyb-track-name">仅下载配乐 / 音轨</div>
              <div class="dyb-track-detail">提取原声音频文件</div>
            </div>
            <span class="dyb-track-go">音频</span>
          </button>
        `);
      }

      bodyEl.innerHTML = cards.join('');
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
          isM4a ? 'm4a' : 'mp3',
          isM4a ? 'audio/mp4' : 'audio/mpeg'
        );
      });
      bodyEl.querySelector('[data-action="dl-images"]')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const go = btn.querySelector('.dyb-track-go');
        go.textContent = '下载中…';
        const items = aweme.images.map((img, i) => ({
          url: img.url,
          filename: buildFilename(aweme, `图${String(i + 1).padStart(2, '0')}`, 'webp'),
        }));
        const res = await sendBridgeRequest('DOWNLOAD_BATCH_IMAGES', { items });
        go.textContent = res?.ok ? `✓ ${res.viaFlux ? '流汐' : 'Chrome'} · 已提交${res.count}张` : '失败';
      });
    }

    function maybeAutoStartLargest(probeData) {
      if (!autoDownloadLargest || panelJob) return;
      const bestTrack =
        probeData?.recommended === 'original' && probeData?.original?.available && probeData?.original?.track
          ? probeData.original.track
          : probeData?.highest || (probeData?.original?.available ? probeData.original.track : null);
      if (bestTrack?.urls?.length) {
        const label = probeData?.recommended === 'original' ? '原片' : '最高画质';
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
    icon.setAttribute('title', '原片探测 / 多线程极速下载 (DouyinBoost)');
    icon.innerHTML = `
      <div class="xgplayer-icon-btn douyinboost-dl-btn" role="button" aria-label="极速下载">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v12"></path>
          <path d="M7 10.5L12 15.5L17 10.5"></path>
          <path d="M4.5 17.5v1.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-1.5"></path>
        </svg>
        <span class="douyinboost-dl-dot"></span>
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
