/**
 * Liquid Glass New Tab — Core Application Logic
 * Zero dependencies · Synchronous first paint · FLIP spring animations
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'liquid_glass_newtab_v1';

  const BG_PRESETS = [
    { name: '暖灰陶', color: '#ACA49F' },
    { name: '雾霭灰', color: '#9BA5AF' },
    { name: '莫兰迪绿', color: '#9BA69A' },
    { name: '亚麻米', color: '#C9BFB4' },
    { name: '海盐蓝', color: '#8CA2B7' },
    { name: '晨雾白', color: '#E8E5E0' },
    { name: '午夜墨', color: '#1A1F29' },
    { name: '深空炭', color: '#161618' }
  ];

  const SITE_COLORS = [
    '#007AFF', '#FF3B30', '#34C759', '#FF9500',
    '#AF52DE', '#5856D6', '#FF2D55', '#1C1C1E', '#00A896'
  ];

  const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  // Crisp inline brand icons so default folders render razor-sharp instantaneously (even offline)
  const BRAND_SVGS = {
    twitter: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="url(#twBg)"/>
      <defs><linearGradient id="twBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop stop-color="#4CC3FF"/><stop offset="1" stop-color="#1D9BF0"/>
      </linearGradient></defs>
      <path d="M49 21.8c-1.2.5-2.6.9-4 1.1 1.4-.9 2.5-2.2 3-3.8-1.3.8-2.8 1.4-4.4 1.7a6.9 6.9 0 0 0-11.8 6.3A19.6 19.6 0 0 1 17.6 20a6.9 6.9 0 0 0 2.1 9.2c-1.1 0-2.2-.3-3.1-.9v.1a6.9 6.9 0 0 0 5.5 6.8c-1 .3-2.1.3-3.1.1a6.9 6.9 0 0 0 6.5 4.8A13.9 13.9 0 0 1 15 43.3 19.6 19.6 0 0 0 45.2 26.8c0-.3 0-.6 0-.9 1.4-1 2.7-2.4 3.8-4.1Z" fill="#FFF"/>
    </svg>`,

    xiaohongshu: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="url(#xhsBg)"/>
      <defs><linearGradient id="xhsBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop stop-color="#FF3B4E"/><stop offset="1" stop-color="#E61E32"/>
      </linearGradient></defs>
      <text x="32" y="38.5" text-anchor="middle" fill="#FFF" font-size="16.5" font-weight="800" font-family="-apple-system,PingFang SC,sans-serif" letter-spacing="0.5">小红书</text>
    </svg>`,

    douyin: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="#121216"/>
      <path d="M37.5 16h5.4c.5 4.2 3 7.4 7.1 8.3v5.6c-3-.2-5.6-1.2-7.5-2.7v11.6a11.3 11.3 0 1 1-11.3-11.3c.7 0 1.4.1 2 .2v5.7a5.7 5.7 0 1 0 4.3 5.5V16Z" fill="#25F4EE" transform="translate(-1.6,-1.2)"/>
      <path d="M37.5 16h5.4c.5 4.2 3 7.4 7.1 8.3v5.6c-3-.2-5.6-1.2-7.5-2.7v11.6a11.3 11.3 0 1 1-11.3-11.3c.7 0 1.4.1 2 .2v5.7a5.7 5.7 0 1 0 4.3 5.5V16Z" fill="#FE2C55" transform="translate(1.5,1.3)"/>
      <path d="M37.5 16h5.4c.5 4.2 3 7.4 7.1 8.3v5.6c-3-.2-5.6-1.2-7.5-2.7v11.6a11.3 11.3 0 1 1-11.3-11.3c.7 0 1.4.1 2 .2v5.7a5.7 5.7 0 1 0 4.3 5.5V16Z" fill="#FFF"/>
    </svg>`,

    gmail: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="#FFFFFF"/>
      <path d="M16 44V24l16 12 16-12v20a2 2 0 0 1-2 2h-4V32l-10 7.5L22 32v14h-4a2 2 0 0 1-2-2Z" fill="#EA4335"/>
      <path d="M16 24v20a2 2 0 0 0 2 2h4V32l-6-4.5Z" fill="#4285F4"/>
      <path d="M48 24v20a2 2 0 0 1-2 2h-4V32l6-4.5Z" fill="#34A853"/>
      <path d="M48 22.5V28l-6 4.5V22l2.8-2.1a2.2 2.2 0 0 1 3.2 2.6Z" fill="#FBBC05"/>
      <path d="M16 22.5V28l6 4.5V22l-2.8-2.1A2.2 2.2 0 0 0 16 22.5Z" fill="#C5221F"/>
      <path d="M22 22l10 7.5L42 22v10.5L32 40l-10-7.5V22Z" fill="#EA4335"/>
    </svg>`,

    github: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="#18191C"/>
      <path fill-rule="evenodd" clip-rule="evenodd" d="M32 14a18 18 0 0 0-5.7 35.1c.9.2 1.2-.4 1.2-.9v-3.2c-5 1.1-6-2.1-6-2.1-.8-2-2-2.6-2-2.6-1.6-1.1.1-1.1.1-1.1 1.8.1 2.7 1.9 2.7 1.9 1.6 2.7 4.2 1.9 5.2 1.5.2-1.2.6-2 1.1-2.4-4-.5-8.2-2-8.2-8.9 0-2 .7-3.6 1.9-4.8-.2-.5-.8-2.3.2-4.8 0 0 1.5-.5 5 1.8a17.2 17.2 0 0 1 9 0c3.4-2.3 5-1.8 5-1.8 1 2.5.4 4.3.2 4.8 1.2 1.2 1.9 2.8 1.9 4.8 0 6.9-4.2 8.4-8.2 8.9.6.6 1.2 1.6 1.2 3.3v4.9c0 .5.3 1.1 1.2.9A18 18 0 0 0 32 14Z" fill="#FFF"/>
    </svg>`,

    bilibili: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="url(#biliBg)"/>
      <defs><linearGradient id="biliBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop stop-color="#FF7BA9"/><stop offset="1" stop-color="#FB7299"/>
      </linearGradient></defs>
      <path d="M23.5 17.5 28 22h8l4.5-4.5" stroke="#FFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="16" y="22" width="32" height="23" rx="6" stroke="#FFF" stroke-width="3.2"/>
      <circle cx="25.5" cy="33" r="2.3" fill="#FFF"/>
      <circle cx="38.5" cy="33" r="2.3" fill="#FFF"/>
    </svg>`,

    youtube: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="#FFFFFF"/>
      <rect x="12" y="19" width="40" height="26" rx="8" fill="#FF0033"/>
      <polygon points="28,26 40,32 28,38" fill="#FFF"/>
    </svg>`,

    notion: `<svg viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" fill="#FFFFFF"/>
      <rect x="15" y="14" width="34" height="36" rx="5" stroke="#18181B" stroke-width="3"/>
      <path d="M24 41V24l15 17V24" stroke="#18181B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  };

  function getDefaultState() {
    return {
      bgColor: '#ACA49F',
      openInNewTab: false,
      smoothSecond: true,
      location: { ...window.WeatherService.DEFAULT_LOCATION },
      folders: [
        {
          id: 'folder-social',
          name: '常用社交',
          sites: [
            { id: 's-x', name: 'X / Twitter', url: 'https://x.com', color: '#1D9BF0' },
            { id: 's-xhs', name: '小红书', url: 'https://www.xiaohongshu.com', color: '#FF2D55' },
            { id: 's-dy', name: '抖音', url: 'https://www.douyin.com', color: '#1C1C1E' },
            { id: 's-bili', name: '哔哩哔哩', url: 'https://www.bilibili.com', color: '#FB7299' },
            { id: 's-yt', name: 'YouTube', url: 'https://www.youtube.com', color: '#FF3B30' }
          ]
        },
        {
          id: 'folder-work',
          name: '邮件办公',
          sites: [
            { id: 's-gmail', name: 'Gmail', url: 'https://mail.google.com', color: '#EA4335' },
            { id: 's-gh', name: 'GitHub', url: 'https://github.com', color: '#1C1C1E' },
            { id: 's-notion', name: 'Notion', url: 'https://www.notion.so', color: '#1C1C1E' }
          ]
        }
      ],
      notes: {}
    };
  }

  // Runtime state
  let state = loadStateSync();
  let homeEditMode = false;
  let folderEditMode = false;
  let activeModalId = null;
  let activeModalSourceEl = null;
  let activeFolderId = null;
  let editingSiteCtx = null; // { folderId, siteId | null }
  let weatherData = null;

  // Calendar view state
  const nowInit = new Date();
  let calViewYear = nowInit.getFullYear();
  let calViewMonth = nowInit.getMonth();
  let calSelectedKey = formatDateKey(nowInit);

  // DOM Cache
  const $ = (id) => document.getElementById(id);
  const dom = {
    stage: $('stage'),
    foldersGrid: $('folders-grid'),
    widgetCalendar: $('widget-calendar'),
    widgetWeather: $('widget-weather'),
    clockTicks: $('clock-ticks'),
    handHour: $('hand-hour'),
    handMinute: $('hand-minute'),
    handSecond: $('hand-second'),
    digitalTime: $('digital-time'),
    digitalDate: $('digital-date'),
    digitalWeekday: $('digital-weekday'),
    digitalLunar: $('digital-lunar'),

    weatherCity: $('weather-city'),
    weatherTemp: $('weather-temp'),
    weatherDesc: $('weather-desc'),
    weatherHl: $('weather-hl'),
    weatherHeroIcon: $('weather-hero-icon'),
    weatherForecastStrip: $('weather-forecast-strip'),

    btnAddFolder: $('btn-add-folder'),
    btnEditMode: $('btn-edit-mode'),
    btnSettings: $('btn-settings'),

    overlayRoot: $('overlay-root'),
    overlayBackdrop: $('overlay-backdrop'),

    modalFolder: $('modal-folder'),
    folderModalTitle: $('folder-modal-title'),
    btnFolderEdit: $('btn-folder-edit'),
    btnFolderDelete: $('btn-folder-delete'),
    folderSitesGrid: $('folder-sites-grid'),
    folderHint: $('folder-hint'),

    modalCalendar: $('modal-calendar'),
    calPrevMonth: $('cal-prev-month'),
    calNextMonth: $('cal-next-month'),
    calMonthTitle: $('cal-month-title'),
    calTodayBtn: $('cal-today-btn'),
    calDaysGrid: $('cal-days-grid'),
    calSelDate: $('cal-sel-date'),
    calSelLunar: $('cal-sel-lunar'),
    calNotesList: $('cal-notes-list'),
    calNoteForm: $('cal-note-form'),
    calNoteInput: $('cal-note-input'),

    modalWeather: $('modal-weather'),
    weatherCitySearch: $('weather-city-search'),
    weatherSearchResults: $('weather-search-results'),
    btnWeatherLocate: $('btn-weather-locate'),
    btnWeatherRefresh: $('btn-weather-refresh'),
    weatherModalCity: $('weather-modal-city'),
    weatherModalTemp: $('weather-modal-temp'),
    weatherModalCond: $('weather-modal-cond'),
    weatherModalSub: $('weather-modal-sub'),
    weatherModalIcon: $('weather-modal-icon'),
    weatherHourlyStrip: $('weather-hourly-strip'),
    weatherDailyList: $('weather-daily-list'),
    weatherMetricsGrid: $('weather-metrics-grid'),
    weatherUpdatedAt: $('weather-updated-at'),

    modalSite: $('modal-site'),
    siteModalHeading: $('site-modal-heading'),
    siteForm: $('site-form'),
    sitePreviewIcon: $('site-preview-icon'),
    sitePreviewName: $('site-preview-name'),
    sitePreviewHost: $('site-preview-host'),
    siteNameInput: $('site-name-input'),
    siteUrlInput: $('site-url-input'),
    siteFolderSelect: $('site-folder-select'),
    siteColorSwatches: $('site-color-swatches'),
    btnSiteDelete: $('btn-site-delete'),

    modalSettings: $('modal-settings'),
    bgPresets: $('bg-presets'),
    bgColorPicker: $('bg-color-picker'),
    bgHexInput: $('bg-hex-input'),
    toggleNewTab: $('toggle-new-tab'),
    toggleSmoothSecond: $('toggle-smooth-second'),
    btnExportData: $('btn-export-data'),
    btnImportData: $('btn-import-data'),
    btnResetData: $('btn-reset-data'),
    importFileInput: $('import-file-input'),

    toast: $('toast')
  };

  /* ========================================================================
     Storage & Persistence (localStorage instant + chrome.storage.local sync)
     ======================================================================== */

  function loadStateSync() {
    const def = getDefaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      return {
        ...def,
        ...parsed,
        location: parsed.location || def.location,
        folders: Array.isArray(parsed.folders) ? parsed.folders : def.folders,
        notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {}
      };
    } catch {
      return def;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [STORAGE_KEY]: state });
    }
  }

  function hydrateFromChromeStorage() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.get([STORAGE_KEY], (res) => {
      if (res && res[STORAGE_KEY]) {
        const def = getDefaultState();
        state = {
          ...def,
          ...res[STORAGE_KEY],
          location: res[STORAGE_KEY].location || def.location,
          folders: Array.isArray(res[STORAGE_KEY].folders) ? res[STORAGE_KEY].folders : def.folders,
          notes: res[STORAGE_KEY].notes || {}
        };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
          // ignore
        }
        applyThemeFromColor(state.bgColor);
        renderFolders();
        initWeather(false);
      }
    });
  }

  /* ========================================================================
     Helpers & Smart Site Name / Icon Auto-Matching
     ======================================================================== */

  const KNOWN_SITES = {
    'x.com': { name: 'X', color: '#1C1C1E' },
    'twitter.com': { name: 'X / Twitter', color: '#1D9BF0' },
    'xiaohongshu.com': { name: '小红书', color: '#FF2D55' },
    'douyin.com': { name: '抖音', color: '#1C1C1E' },
    'tiktok.com': { name: 'TikTok', color: '#1C1C1E' },
    'bilibili.com': { name: '哔哩哔哩', color: '#FB7299' },
    'youtube.com': { name: 'YouTube', color: '#FF3B30' },
    'youtu.be': { name: 'YouTube', color: '#FF3B30' },
    'mail.google.com': { name: 'Gmail', color: '#EA4335' },
    'gmail.com': { name: 'Gmail', color: '#EA4335' },
    'github.com': { name: 'GitHub', color: '#1C1C1E' },
    'notion.so': { name: 'Notion', color: '#1C1C1E' },
    'notion.site': { name: 'Notion', color: '#1C1C1E' },
    'zhihu.com': { name: '知乎', color: '#007AFF' },
    'weibo.com': { name: '微博', color: '#FF3B30' },
    'douban.com': { name: '豆瓣', color: '#34C759' },
    'taobao.com': { name: '淘宝', color: '#FF9500' },
    'tmall.com': { name: '天猫', color: '#FF3B30' },
    'jd.com': { name: '京东', color: '#FF3B30' },
    'baidu.com': { name: '百度', color: '#007AFF' },
    'pan.baidu.com': { name: '百度网盘', color: '#007AFF' },
    'alipan.com': { name: '阿里云盘', color: '#5856D6' },
    'aliyundrive.com': { name: '阿里云盘', color: '#5856D6' },
    'aliyun.com': { name: '阿里云', color: '#FF9500' },
    'v2ex.com': { name: 'V2EX', color: '#1C1C1E' },
    'juejin.cn': { name: '掘金', color: '#007AFF' },
    'csdn.net': { name: 'CSDN', color: '#FF3B30' },
    'feishu.cn': { name: '飞书', color: '#007AFF' },
    'yuque.com': { name: '语雀', color: '#34C759' },
    'weread.qq.com': { name: '微信读书', color: '#007AFF' },
    'music.163.com': { name: '网易云音乐', color: '#FF3B30' },
    'y.qq.com': { name: 'QQ音乐', color: '#34C759' },
    'mail.qq.com': { name: 'QQ邮箱', color: '#007AFF' },
    'mail.163.com': { name: '网易邮箱', color: '#FF3B30' },
    'deepseek.com': { name: 'DeepSeek', color: '#5856D6' },
    'chat.deepseek.com': { name: 'DeepSeek', color: '#5856D6' },
    'kimi.moonshot.cn': { name: 'Kimi', color: '#1C1C1E' },
    'kimi.ai': { name: 'Kimi', color: '#1C1C1E' },
    'chatgpt.com': { name: 'ChatGPT', color: '#00A896' },
    'openai.com': { name: 'OpenAI', color: '#1C1C1E' },
    'claude.ai': { name: 'Claude', color: '#FF9500' },
    'gemini.google.com': { name: 'Gemini', color: '#5856D6' },
    'google.com': { name: 'Google', color: '#007AFF' },
    'drive.google.com': { name: 'Google Drive', color: '#34C759' },
    'docs.google.com': { name: 'Google Docs', color: '#007AFF' },
    'calendar.google.com': { name: 'Google 日历', color: '#007AFF' },
    'figma.com': { name: 'Figma', color: '#AF52DE' },
    'linear.app': { name: 'Linear', color: '#5856D6' },
    'vercel.com': { name: 'Vercel', color: '#1C1C1E' },
    'cloudflare.com': { name: 'Cloudflare', color: '#FF9500' },
    'reddit.com': { name: 'Reddit', color: '#FF3B30' },
    'discord.com': { name: 'Discord', color: '#5856D6' },
    'telegram.org': { name: 'Telegram', color: '#007AFF' },
    'web.telegram.org': { name: 'Telegram', color: '#007AFF' },
    'spotify.com': { name: 'Spotify', color: '#34C759' },
    'netflix.com': { name: 'Netflix', color: '#FF3B30' },
    'apple.com': { name: 'Apple', color: '#1C1C1E' },
    'amazon.com': { name: 'Amazon', color: '#FF9500' },
    'wikipedia.org': { name: 'Wikipedia', color: '#1C1C1E' },
    'stackoverflow.com': { name: 'Stack Overflow', color: '#FF9500' },
    'npmjs.com': { name: 'npm', color: '#FF3B30' },
    'bing.com': { name: 'Bing', color: '#00A896' },
    'instagram.com': { name: 'Instagram', color: '#FF2D55' },
    'linkedin.com': { name: 'LinkedIn', color: '#007AFF' },
    'medium.com': { name: 'Medium', color: '#1C1C1E' },
    'twitch.tv': { name: 'Twitch', color: '#AF52DE' },
    'news.ycombinator.com': { name: 'Hacker News', color: '#FF9500' }
  };

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function normalizeUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function extractHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      return '';
    }
  }

  function inferSiteMeta(rawUrl) {
    const normalized = normalizeUrl(rawUrl);
    const host = extractHost(normalized);
    if (!host || !host.includes('.')) {
      return { url: normalized, host: '', name: '', color: null };
    }

    // Exact host match first, then parent registrable domain match
    if (KNOWN_SITES[host]) {
      return { url: normalized, host, ...KNOWN_SITES[host] };
    }
    const parts = host.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      const parent = parts.slice(i).join('.');
      if (KNOWN_SITES[parent]) {
        return { url: normalized, host, ...KNOWN_SITES[parent] };
      }
    }

    // Derive clean human-readable name from domain label (e.g. docs.stripe.com -> Stripe)
    const multiPartTlds = new Set(['co.uk', 'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.hk', 'com.tw', 'co.jp', 'com.au']);
    const tail2 = parts.slice(-2).join('.');
    let labelIdx = multiPartTlds.has(tail2) && parts.length >= 3 ? parts.length - 3 : parts.length - 2;
    if (labelIdx < 0) labelIdx = 0;
    const rawLabel = parts[labelIdx] || parts[0];
    const cleanName = rawLabel
      .split(/[-_]+/)
      .filter(Boolean)
      .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
      .join(' ');

    // Deterministic color from host string
    let hash = 0;
    for (let i = 0; i < host.length; i++) hash = (hash * 31 + host.charCodeAt(i)) | 0;
    const color = SITE_COLORS[Math.abs(hash) % SITE_COLORS.length];

    return { url: normalized, host, name: cleanName, color };
  }

  function getBrandKey(url) {
    const host = extractHost(url);
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) return 'twitter';
    if (host.includes('xiaohongshu.com')) return 'xiaohongshu';
    if (host.includes('douyin.com') || host.includes('tiktok.com')) return 'douyin';
    if (host === 'mail.google.com' || host === 'gmail.com') return 'gmail';
    if (host === 'github.com' || host.endsWith('.github.com')) return 'github';
    if (host.includes('bilibili.com')) return 'bilibili';
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube';
    if (host.includes('notion.so') || host.includes('notion.site')) return 'notion';
    return null;
  }

  function getFaviconCandidates(url) {
    const host = extractHost(url);
    if (!host) return [];
    const list = [];
    // Google high-res favicon works even for sites never visited in Chrome
    list.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`);
    list.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`);
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
      list.push(`chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=128`);
    }
    return list;
  }

  function createSiteIconNode(site, sizeClass, tagName = 'div') {
    const box = document.createElement(tagName);
    box.className = sizeClass;

    const brand = getBrandKey(site.url);
    if (brand && BRAND_SVGS[brand]) {
      box.innerHTML = BRAND_SVGS[brand];
      return box;
    }

    const fallbackColor = site.color || '#007AFF';
    const initial = (site.name || extractHost(site.url) || '?').trim().charAt(0).toUpperCase();
    const candidates = getFaviconCandidates(site.url);

    const showMonogram = () => {
      box.innerHTML = '';
      box.classList.remove('is-favicon');
      box.classList.add('is-monogram');
      box.style.background = fallbackColor;
      box.textContent = initial;
    };

    if (!candidates.length) {
      showMonogram();
      return box;
    }

    box.classList.add('is-favicon');
    const img = document.createElement('img');
    let idx = 0;
    img.src = candidates[idx];
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', () => {
      if (img.naturalWidth > 0 && img.naturalWidth <= 24) {
        box.classList.add('is-favicon-small');
      } else {
        box.classList.remove('is-favicon-small');
      }
    });
    img.addEventListener('error', () => {
      idx += 1;
      if (idx < candidates.length) {
        img.src = candidates[idx];
      } else {
        showMonogram();
      }
    });
    box.appendChild(img);
    return box;
  }

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2200);
  }

  /* ========================================================================
     Solid Background Color & Automatic Light/Dark Glass Contrast
     ======================================================================== */

  function hexToRgb(hex) {
    const clean = hex.replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function applyThemeFromColor(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return;
    document.documentElement.style.setProperty('--bg-color', hex);

    // Perceived luminance (0..255)
    const lum = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    const isDark = lum < 110;
    const isVeryLight = lum > 208;

    document.body.classList.toggle('theme-dark', isDark);
    document.body.classList.toggle('theme-light', !isDark);
    document.body.classList.toggle('bg-very-light', isVeryLight);
  }

  /* ========================================================================
     Widget 1: Analog + Digital Clock & Lunar Date
     ======================================================================== */

  let clockRafId = 0;
  let lastMinuteKey = '';

  function buildClockTicks() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 12; i++) {
      // Skip 12, 3, 6, 9 where numbers sit
      if (i % 3 === 0) continue;
      const angle = (i * 30 * Math.PI) / 180;
      const r1 = 44;
      const r2 = 48.5;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('class', 'clock-tick');
      line.setAttribute('x1', (60 + r1 * Math.sin(angle)).toFixed(2));
      line.setAttribute('y1', (60 - r1 * Math.cos(angle)).toFixed(2));
      line.setAttribute('x2', (60 + r2 * Math.sin(angle)).toFixed(2));
      line.setAttribute('y2', (60 - r2 * Math.cos(angle)).toFixed(2));
      frag.appendChild(line);
    }
    dom.clockTicks.appendChild(frag);
  }

  function renderClockFrame() {
    const now = new Date();
    const ms = now.getMilliseconds();
    const sec = now.getSeconds() + (state.smoothSecond ? ms / 1000 : 0);
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;

    dom.handHour.style.transform = `rotate(${(hr * 30).toFixed(2)}deg)`;
    dom.handMinute.style.transform = `rotate(${(min * 6).toFixed(2)}deg)`;
    dom.handSecond.style.transform = `rotate(${(sec * 6).toFixed(2)}deg)`;

    const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
    if (minuteKey !== lastMinuteKey) {
      lastMinuteKey = minuteKey;
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      dom.digitalTime.textContent = `${hh} : ${mm}`;
      dom.digitalDate.textContent = `${now.getMonth() + 1}月${now.getDate()}日`;
      dom.digitalWeekday.textContent = WEEKDAYS_CN[now.getDay()];

      const lunar = window.LunarCalendar.getLunarInfo(now);
      dom.digitalLunar.textContent = lunar.fullText || '';
    }

    if (!document.hidden) {
      if (state.smoothSecond) {
        clockRafId = requestAnimationFrame(renderClockFrame);
      } else {
        clockRafId = setTimeout(renderClockFrame, 1000 - now.getMilliseconds() + 12);
      }
    }
  }

  function startClock() {
    stopClock();
    renderClockFrame();
  }

  function stopClock() {
    if (clockRafId) {
      cancelAnimationFrame(clockRafId);
      clearTimeout(clockRafId);
      clockRafId = 0;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopClock();
    else startClock();
  });

  /* ========================================================================
     Widget 2: Weather Widget & Detailed Sheet
     ======================================================================== */

  function renderWeatherWidget(data) {
    if (!data) return;
    const info = window.WeatherService.interpretWMO(data.current.code, data.current.isDay);
    dom.widgetWeather.dataset.sky = info.sky;
    dom.weatherCity.textContent = data.location.name;
    dom.weatherTemp.textContent = `${data.current.temp}°`;
    dom.weatherDesc.textContent = info.text;

    const today = data.daily[0];
    if (today) {
      dom.weatherHl.textContent = `最高 ${today.max}°  最低 ${today.min}°`;
    }

    dom.weatherHeroIcon.innerHTML = window.WeatherService.getWeatherSVG(info.icon, 74);

    const frag = document.createDocumentFragment();
    data.daily.slice(0, 7).forEach((day) => {
      const dayInfo = window.WeatherService.interpretWMO(day.code, 1);
      const item = document.createElement('div');
      item.className = 'wf-item';
      item.innerHTML = `
        <span class="wf-day">${day.label}</span>
        <span class="wf-icon">${window.WeatherService.getWeatherSVG(dayInfo.icon, 22)}</span>
        <span class="wf-range">${day.max}°/${day.min}°</span>
      `;
      frag.appendChild(item);
    });
    dom.weatherForecastStrip.innerHTML = '';
    dom.weatherForecastStrip.appendChild(frag);
  }

  function renderWeatherModal(data) {
    if (!data) return;
    const info = window.WeatherService.interpretWMO(data.current.code, data.current.isDay);
    const today = data.daily[0] || { max: '--', min: '--' };

    dom.weatherModalCity.textContent = data.location.sub
      ? `${data.location.name} · ${data.location.sub}`
      : data.location.name;
    dom.weatherModalTemp.textContent = `${data.current.temp}°`;
    dom.weatherModalCond.textContent = info.text;
    dom.weatherModalSub.textContent = `最高 ${today.max}° · 最低 ${today.min}° · 体感 ${data.current.apparent}°`;
    dom.weatherModalIcon.innerHTML = window.WeatherService.getWeatherSVG(info.icon, 80);

    // Hourly Strip
    const hFrag = document.createDocumentFragment();
    (data.hourly || []).forEach((h) => {
      const hInfo = window.WeatherService.interpretWMO(h.code, h.isDay);
      const pill = document.createElement('div');
      pill.className = 'hourly-pill';
      pill.innerHTML = `
        <span class="hourly-time">${h.label}</span>
        <span>${window.WeatherService.getWeatherSVG(hInfo.icon, 24)}</span>
        <span class="hourly-temp">${h.temp}°</span>
      `;
      hFrag.appendChild(pill);
    });
    dom.weatherHourlyStrip.innerHTML = '';
    dom.weatherHourlyStrip.appendChild(hFrag);

    // 7-Day List with Temperature Range Bars
    const mins = data.daily.map((d) => d.min);
    const maxs = data.daily.map((d) => d.max);
    const weekMin = Math.min(...mins);
    const weekMax = Math.max(...maxs);
    const span = Math.max(1, weekMax - weekMin);

    const dFrag = document.createDocumentFragment();
    data.daily.forEach((d) => {
      const dInfo = window.WeatherService.interpretWMO(d.code, 1);
      const leftPct = ((d.min - weekMin) / span) * 100;
      const widthPct = Math.max(10, ((d.max - d.min) / span) * 100);
      const row = document.createElement('div');
      row.className = 'daily-row';
      row.innerHTML = `
        <span class="daily-day">${d.label}</span>
        <span>${window.WeatherService.getWeatherSVG(dInfo.icon, 22)}</span>
        <span class="daily-min">${d.min}°</span>
        <div class="temp-bar-track">
          <div class="temp-bar-fill" style="left:${leftPct.toFixed(1)}%;width:${Math.min(100 - leftPct, widthPct).toFixed(1)}%"></div>
        </div>
        <span class="daily-max">${d.max}°</span>
      `;
      dFrag.appendChild(row);
    });
    dom.weatherDailyList.innerHTML = '';
    dom.weatherDailyList.appendChild(dFrag);

    // Metrics
    const metrics = [
      { label: '体感温度', val: `${data.current.apparent}°` },
      { label: '相对湿度', val: `${data.current.humidity}%` },
      { label: '风速', val: `${data.current.windSpeed} km/h` },
      { label: '紫外线指数', val: `${data.current.uvIndex}` },
      { label: '日出 / 日落', val: `${data.sunrise} / ${data.sunset}` },
      { label: '当前降水', val: `${data.current.precipitation} mm` }
    ];
    dom.weatherMetricsGrid.innerHTML = metrics
      .map((m) => `<div class="metric-card"><span class="metric-label">${m.label}</span><span class="metric-val">${m.val}</span></div>`)
      .join('');

    const upd = new Date(data.updatedAt);
    const updTime = `${String(upd.getHours()).padStart(2, '0')}:${String(upd.getMinutes()).padStart(2, '0')}`;
    dom.weatherUpdatedAt.textContent = data.isFallback
      ? '离线示例数据 · 点击右上角刷新获取实时天气'
      : `数据来源 Open-Meteo · 更新于 ${updTime}`;
  }

  async function initWeather(force = false) {
    const cached = window.WeatherService.loadCache();
    if (cached) {
      weatherData = cached;
      renderWeatherWidget(weatherData);
      if (activeModalId === 'modal-weather') renderWeatherModal(weatherData);
    } else {
      weatherData = window.WeatherService.createFallbackWeather(state.location);
      renderWeatherWidget(weatherData);
    }

    if (!force && window.WeatherService.isCacheFresh(cached, state.location)) {
      return;
    }

    try {
      const fresh = await window.WeatherService.fetchWeather(state.location);
      weatherData = fresh;
      renderWeatherWidget(weatherData);
      if (activeModalId === 'modal-weather') renderWeatherModal(weatherData);
    } catch {
      // Keep cached/fallback silently for speed
    }
  }

  /* ========================================================================
     Folders Grid (二级菜单) & Drag-and-Drop Reorder
     ======================================================================== */

  let draggedFolderId = null;

  function renderFolders() {
    const count = state.folders.length;
    dom.foldersGrid.classList.remove('cols-1', 'cols-3');
    if (count <= 2) dom.foldersGrid.classList.add('cols-1');
    else if (count >= 5) dom.foldersGrid.classList.add('cols-3');

    const frag = document.createDocumentFragment();

    state.folders.forEach((folder) => {
      const slot = document.createElement('div');
      slot.className = 'tile-slot';
      if (homeEditMode) slot.classList.add('editing-folder');
      slot.dataset.folderId = folder.id;

      if (homeEditMode) {
        slot.draggable = true;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'folder-remove-badge';
        delBtn.setAttribute('aria-label', `删除文件夹 ${folder.name}`);
        delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteFolder(folder.id);
        });
        slot.appendChild(delBtn);

        slot.addEventListener('dragstart', () => {
          draggedFolderId = folder.id;
          slot.classList.add('dragging');
        });
        slot.addEventListener('dragend', () => {
          draggedFolderId = null;
          slot.classList.remove('dragging');
          dom.foldersGrid.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        slot.addEventListener('dragover', (e) => {
          if (!draggedFolderId || draggedFolderId === folder.id) return;
          e.preventDefault();
          slot.classList.add('drag-over');
        });
        slot.addEventListener('dragleave', () => slot.classList.remove('drag-over'));
        slot.addEventListener('drop', (e) => {
          e.preventDefault();
          slot.classList.remove('drag-over');
          if (!draggedFolderId || draggedFolderId === folder.id) return;
          const fromIdx = state.folders.findIndex((f) => f.id === draggedFolderId);
          const toIdx = state.folders.findIndex((f) => f.id === folder.id);
          if (fromIdx < 0 || toIdx < 0) return;
          const [moved] = state.folders.splice(fromIdx, 1);
          state.folders.splice(toIdx, 0, moved);
          saveState();
          renderFolders();
        });
      }

      const card = document.createElement('div');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.className = 'glass-surface folder-card';
      card.setAttribute('aria-label', `打开文件夹 ${folder.name}`);
      card.dataset.folderId = folder.id;

      if (folder.sites.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'folder-empty-hint';
        empty.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>空文件夹</span>`;
        card.appendChild(empty);
      } else {
        const hasMore = folder.sites.length > 9;
        const previewSites = hasMore ? folder.sites.slice(0, 8) : folder.sites.slice(0, 9);
        previewSites.forEach((site) => {
          const iconLink = createSiteIconNode(site, 'folder-mini-icon', 'a');
          iconLink.href = site.url;
          iconLink.title = site.name;
          iconLink.setAttribute('aria-label', site.name);
          if (state.openInNewTab) {
            iconLink.target = '_blank';
            iconLink.rel = 'noopener noreferrer';
          }
          iconLink.addEventListener('click', (e) => {
            if (homeEditMode) {
              e.preventDefault();
              return;
            }
            e.stopPropagation();
          });
          card.appendChild(iconLink);
        });
        if (hasMore) {
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'folder-mini-more';
          more.textContent = `+${folder.sites.length - 8}`;
          more.setAttribute('aria-label', `展开文件夹 ${folder.name}`);
          more.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!homeEditMode) openFolderModal(folder.id, card);
          });
          card.appendChild(more);
        }
      }

      card.addEventListener('click', () => {
        if (homeEditMode) return;
        openFolderModal(folder.id, card);
      });

      card.addEventListener('keydown', (e) => {
        if (e.target !== card) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!homeEditMode) openFolderModal(folder.id, card);
        }
      });

      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'tile-label tile-label-btn';
      label.textContent = folder.name;
      label.setAttribute('aria-label', `展开文件夹 ${folder.name}`);
      label.addEventListener('click', () => {
        if (!homeEditMode) openFolderModal(folder.id, card);
      });

      slot.appendChild(card);
      slot.appendChild(label);
      frag.appendChild(slot);
    });

    dom.foldersGrid.innerHTML = '';
    dom.foldersGrid.appendChild(frag);
  }

  function createFolder() {
    if (homeEditMode) toggleHomeEditMode(false);
    const newFolder = {
      id: uid('folder'),
      name: `文件夹 ${state.folders.length + 1}`,
      sites: []
    };
    state.folders.push(newFolder);
    saveState();
    renderFolders();

    const newCard = dom.foldersGrid.querySelector(`.folder-card[data-folder-id="${newFolder.id}"]`);
    openFolderModal(newFolder.id, newCard, true);
  }

  function deleteFolder(folderId) {
    const folder = state.folders.find((f) => f.id === folderId);
    if (!folder) return;
    if (folder.sites.length > 0 && !window.confirm(`确定删除文件夹「${folder.name}」及其中的 ${folder.sites.length} 个网站吗？`)) {
      return;
    }
    state.folders = state.folders.filter((f) => f.id !== folderId);
    saveState();
    renderFolders();
    if (activeFolderId === folderId) {
      closeActiveModal();
    }
    showToast(`已删除「${folder.name}」`);
  }

  function toggleHomeEditMode(force) {
    homeEditMode = typeof force === 'boolean' ? force : !homeEditMode;
    document.body.classList.toggle('edit-mode', homeEditMode);
    dom.btnEditMode.setAttribute('aria-pressed', String(homeEditMode));
    renderFolders();
    if (homeEditMode) showToast('拖拽文件夹可排序 · 点击左上角可删除');
  }

  /* ========================================================================
     Expanded Folder Sheet (二级菜单内容 & 拖拽排序)
     ======================================================================== */

  let draggedSiteId = null;

  function openFolderModal(folderId, sourceEl, focusTitle = false) {
    const folder = state.folders.find((f) => f.id === folderId);
    if (!folder) return;
    activeFolderId = folderId;
    folderEditMode = false;
    dom.btnFolderEdit.setAttribute('aria-pressed', 'false');
    dom.btnFolderDelete.hidden = true;
    dom.folderModalTitle.value = folder.name;
    renderFolderSites();
    openModalFromElement('modal-folder', sourceEl);

    if (focusTitle) {
      setTimeout(() => {
        dom.folderModalTitle.focus();
        dom.folderModalTitle.select();
      }, 280);
    }
  }

  function renderFolderSites() {
    const folder = state.folders.find((f) => f.id === activeFolderId);
    if (!folder) return;

    const frag = document.createDocumentFragment();

    folder.sites.forEach((site) => {
      const link = document.createElement('a');
      link.className = 'site-item';
      link.href = site.url;
      if (state.openInNewTab) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      link.draggable = true;
      link.dataset.siteId = site.id;

      link.appendChild(createSiteIconNode(site, 'site-icon-box'));

      const nameEl = document.createElement('span');
      nameEl.className = 'site-name';
      nameEl.textContent = site.name;
      link.appendChild(nameEl);

      if (folderEditMode) {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          openSiteEditor(folder.id, site.id);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'site-del-badge';
        delBtn.setAttribute('aria-label', `删除 ${site.name}`);
        delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
        delBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          folder.sites = folder.sites.filter((s) => s.id !== site.id);
          saveState();
          renderFolderSites();
          renderFolders();
        });

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'site-edit-badge';
        editBtn.setAttribute('aria-label', `编辑 ${site.name}`);
        editBtn.innerHTML = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`;
        editBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openSiteEditor(folder.id, site.id);
        });

        link.appendChild(delBtn);
        link.appendChild(editBtn);
      }

      // Drag-and-drop site reordering inside folder
      link.addEventListener('dragstart', () => {
        draggedSiteId = site.id;
        link.classList.add('dragging');
      });
      link.addEventListener('dragend', () => {
        draggedSiteId = null;
        link.classList.remove('dragging');
        dom.folderSitesGrid.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
      link.addEventListener('dragover', (e) => {
        if (!draggedSiteId || draggedSiteId === site.id) return;
        e.preventDefault();
        link.classList.add('drag-over');
      });
      link.addEventListener('dragleave', () => link.classList.remove('drag-over'));
      link.addEventListener('drop', (e) => {
        e.preventDefault();
        link.classList.remove('drag-over');
        if (!draggedSiteId || draggedSiteId === site.id) return;
        const fromIdx = folder.sites.findIndex((s) => s.id === draggedSiteId);
        const toIdx = folder.sites.findIndex((s) => s.id === site.id);
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = folder.sites.splice(fromIdx, 1);
        folder.sites.splice(toIdx, 0, moved);
        saveState();
        renderFolderSites();
        renderFolders();
      });

      frag.appendChild(link);
    });

    // Add Site (+) button inside folder
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'site-add-btn';
    addBtn.innerHTML = `
      <span class="site-add-box">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </span>
      <span class="site-name">添加网站</span>
    `;
    addBtn.addEventListener('click', () => openSiteEditor(folder.id, null));
    frag.appendChild(addBtn);

    dom.folderSitesGrid.innerHTML = '';
    dom.folderSitesGrid.appendChild(frag);

    dom.folderHint.textContent = folderEditMode
      ? '点击图标可修改网址或移动分类 · 点击右上角垃圾桶删除文件夹'
      : '拖拽图标可排序 · 点击标题可重命名';
  }

  /* ========================================================================
     Add / Edit Website Modal
     ======================================================================== */

  let selectedSiteColor = SITE_COLORS[0];
  let siteNameManuallyEdited = false;
  let siteColorManuallyPicked = false;
  let previewDebounce = null;

  function renderSiteColorSwatches() {
    dom.siteColorSwatches.innerHTML = '';
    SITE_COLORS.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-dot${c === selectedSiteColor ? ' selected' : ''}`;
      btn.style.backgroundColor = c;
      btn.setAttribute('aria-label', `选择颜色 ${c}`);
      btn.addEventListener('click', () => {
        selectedSiteColor = c;
        siteColorManuallyPicked = true;
        renderSiteColorSwatches();
        updateSitePreview(false);
      });
      dom.siteColorSwatches.appendChild(btn);
    });
  }

  function updateSitePreview(autoFillFields = true) {
    const rawUrl = dom.siteUrlInput.value.trim();
    const inferred = inferSiteMeta(rawUrl);

    if (autoFillFields && inferred.host) {
      if (!siteNameManuallyEdited) {
        dom.siteNameInput.value = inferred.name;
      }
      if (!siteColorManuallyPicked && inferred.color) {
        selectedSiteColor = inferred.color;
        renderSiteColorSwatches();
      }
    }

    const displayName = dom.siteNameInput.value.trim() || inferred.name || '输入网址自动识别';
    const displayHost = inferred.host || '自动匹配站点名称与图标';

    dom.sitePreviewName.textContent = displayName;
    dom.sitePreviewHost.textContent = displayHost;

    dom.sitePreviewIcon.innerHTML = '';
    if (inferred.host) {
      dom.sitePreviewIcon.appendChild(
        createSiteIconNode(
          { url: inferred.url, name: displayName, color: selectedSiteColor },
          'site-preview-icon-box'
        )
      );
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'site-preview-icon-box is-monogram';
      placeholder.style.background = selectedSiteColor;
      placeholder.textContent = (dom.siteNameInput.value.trim().charAt(0) || '+').toUpperCase();
      dom.sitePreviewIcon.appendChild(placeholder);
    }
  }

  function openSiteEditor(folderId, siteId) {
    editingSiteCtx = { folderId, siteId };
    const folder = state.folders.find((f) => f.id === folderId);
    const site = siteId && folder ? folder.sites.find((s) => s.id === siteId) : null;

    siteNameManuallyEdited = Boolean(site);
    siteColorManuallyPicked = Boolean(site);

    dom.siteModalHeading.textContent = site ? '编辑网站' : '添加网站';
    dom.siteUrlInput.value = site ? site.url : '';
    dom.siteNameInput.value = site ? site.name : '';
    selectedSiteColor = site?.color || SITE_COLORS[0];
    renderSiteColorSwatches();
    updateSitePreview(false);

    dom.siteFolderSelect.innerHTML = state.folders
      .map((f) => `<option value="${f.id}">${f.name}</option>`)
      .join('');
    dom.siteFolderSelect.value = folderId;
    dom.btnSiteDelete.hidden = !site;

    dom.modalFolder.hidden = true;
    dom.modalSite.hidden = false;
    animateModalPopIn(dom.modalSite);
    setTimeout(() => dom.siteUrlInput.focus(), 120);
  }

  function closeSiteEditorBackToFolder() {
    clearTimeout(previewDebounce);
    dom.modalSite.hidden = true;
    editingSiteCtx = null;
    if (activeFolderId && state.folders.some((f) => f.id === activeFolderId)) {
      dom.modalFolder.hidden = false;
      renderFolderSites();
      animateModalPopIn(dom.modalFolder);
    } else {
      closeActiveModal();
    }
  }

  /* ========================================================================
     Calendar Detail Sheet & Persistent Day Notes
     ======================================================================== */

  function renderCalendarModal() {
    dom.calMonthTitle.textContent = `${calViewYear}年 ${calViewMonth + 1}月`;
    const todayKey = formatDateKey(new Date());

    const firstDay = new Date(calViewYear, calViewMonth, 1);
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(calViewYear, calViewMonth, 1 - startOffset);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const key = formatDateKey(cellDate);
      const isCurrentMonth = cellDate.getMonth() === calViewMonth;
      const lunar = window.LunarCalendar.getLunarInfo(cellDate);
      const hasNotes = Array.isArray(state.notes[key]) && state.notes[key].length > 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day-cell';
      if (!isCurrentMonth) btn.classList.add('other-month');
      if (key === todayKey) btn.classList.add('is-today');
      if (key === calSelectedKey) btn.classList.add('is-selected');
      if (lunar.isFestival) btn.classList.add('is-festival');

      btn.innerHTML = `
        <span class="cal-day-num">${cellDate.getDate()}</span>
        <span class="cal-day-lunar">${lunar.label}</span>
        ${hasNotes ? '<span class="cal-note-dot" aria-hidden="true"></span>' : ''}
      `;
      btn.addEventListener('click', () => {
        calSelectedKey = key;
        if (!isCurrentMonth) {
          calViewYear = cellDate.getFullYear();
          calViewMonth = cellDate.getMonth();
        }
        renderCalendarModal();
      });
      frag.appendChild(btn);
    }

    dom.calDaysGrid.innerHTML = '';
    dom.calDaysGrid.appendChild(frag);
    renderCalendarSidePanel();
  }

  function renderCalendarSidePanel() {
    const [y, m, d] = calSelectedKey.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const lunar = window.LunarCalendar.getLunarInfo(dateObj);

    dom.calSelDate.textContent = `${m}月${d}日 ${WEEKDAYS_CN[dateObj.getDay()]}`;
    dom.calSelLunar.textContent = lunar.fullText || `${y}年`;

    const list = state.notes[calSelectedKey] || [];
    dom.calNotesList.innerHTML = '';

    if (list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'cal-notes-empty';
      empty.textContent = '当日暂无备忘，在下方输入快速添加';
      dom.calNotesList.appendChild(empty);
      return;
    }

    list.forEach((note) => {
      const li = document.createElement('li');
      li.className = `cal-note-item${note.done ? ' done' : ''}`;

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'cal-note-check';
      check.checked = Boolean(note.done);
      check.addEventListener('change', () => {
        note.done = check.checked;
        saveState();
        renderCalendarSidePanel();
      });

      const txt = document.createElement('span');
      txt.className = 'cal-note-text';
      txt.textContent = note.text;

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'cal-note-del';
      del.setAttribute('aria-label', '删除备忘');
      del.textContent = '×';
      del.addEventListener('click', () => {
        state.notes[calSelectedKey] = (state.notes[calSelectedKey] || []).filter((n) => n.id !== note.id);
        if (state.notes[calSelectedKey].length === 0) delete state.notes[calSelectedKey];
        saveState();
        renderCalendarModal();
      });

      li.append(check, txt, del);
      dom.calNotesList.appendChild(li);
    });
  }

  /* ========================================================================
     Settings Sheet (Solid Background Color Presets + Backup)
     ======================================================================== */

  function renderSettingsModal() {
    dom.bgPresets.innerHTML = '';
    BG_PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bg-preset-btn${state.bgColor.toUpperCase() === preset.color.toUpperCase() ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="bg-preset-circle" style="background-color:${preset.color}"></span>
        <span class="bg-preset-name">${preset.name}</span>
      `;
      btn.addEventListener('click', () => {
        setSolidBgColor(preset.color);
        renderSettingsModal();
      });
      dom.bgPresets.appendChild(btn);
    });

    dom.bgColorPicker.value = state.bgColor;
    dom.bgHexInput.value = state.bgColor.toUpperCase();
    dom.toggleNewTab.checked = Boolean(state.openInNewTab);
    dom.toggleSmoothSecond.checked = Boolean(state.smoothSecond);
  }

  function setSolidBgColor(hex) {
    if (!hexToRgb(hex)) return;
    state.bgColor = hex.toUpperCase();
    applyThemeFromColor(state.bgColor);
    dom.bgColorPicker.value = state.bgColor;
    dom.bgHexInput.value = state.bgColor;
    saveState();
  }

  /* ========================================================================
     Shared-Element FLIP Morph Modal Controller (iOS Fluid Zoom)
     ======================================================================== */

  let closingAnim = null;

  function cancelClosingAnim() {
    if (closingAnim) {
      closingAnim.onfinish = null;
      closingAnim.cancel();
      closingAnim = null;
    }
  }

  function hideAllModals() {
    [dom.modalFolder, dom.modalCalendar, dom.modalWeather, dom.modalSite, dom.modalSettings].forEach((m) => {
      m.hidden = true;
    });
  }

  function animateModalPopIn(modalEl) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    modalEl.animate(
      [
        { opacity: 0, transform: 'scale(0.92) translateY(10px)' },
        { opacity: 1, transform: 'scale(1) translateY(0)' }
      ],
      { duration: 300, easing: 'cubic-bezier(0.22, 1.08, 0.36, 1)', fill: 'both' }
    );
  }

  function openModalFromElement(modalId, sourceEl) {
    const modalEl = $(modalId);
    if (!modalEl) return;

    cancelClosingAnim();
    hideAllModals();
    activeModalId = modalId;
    activeModalSourceEl = sourceEl || null;

    dom.overlayRoot.classList.add('active');
    dom.overlayRoot.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    modalEl.hidden = false;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (sourceEl) {
      const fromRect = sourceEl.getBoundingClientRect();
      const toRect = modalEl.getBoundingClientRect();
      const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      const scale = Math.max(0.36, Math.min(0.88, Math.min(fromRect.width / toRect.width, fromRect.height / toRect.height)));

      modalEl.animate(
        [
          {
            opacity: 0.25,
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`,
            borderRadius: '44px'
          },
          {
            opacity: 1,
            transform: 'translate3d(0, 0, 0) scale(1)',
            borderRadius: '32px'
          }
        ],
        {
          duration: 430,
          easing: 'cubic-bezier(0.22, 1.06, 0.36, 1)',
          fill: 'both'
        }
      );
    } else {
      animateModalPopIn(modalEl);
    }
  }

  function closeActiveModal() {
    if (!activeModalId) return;
    cancelClosingAnim();

    const modalEl = !dom.modalSite.hidden ? dom.modalSite : $(activeModalId);
    const sourceEl = activeModalSourceEl;

    activeModalId = null;
    activeModalSourceEl = null;
    activeFolderId = null;
    editingSiteCtx = null;

    dom.overlayRoot.classList.remove('active');
    dom.overlayRoot.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    dom.weatherSearchResults.hidden = true;

    const finish = () => {
      if (!activeModalId) hideAllModals();
    };

    if (!modalEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    let anim;
    if (sourceEl && document.body.contains(sourceEl) && modalEl !== dom.modalSite) {
      const fromRect = sourceEl.getBoundingClientRect();
      const toRect = modalEl.getBoundingClientRect();
      const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      const scale = Math.max(0.4, Math.min(0.85, Math.min(fromRect.width / toRect.width, fromRect.height / toRect.height)));
      anim = modalEl.animate(
        [
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
          { opacity: 0, transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})` }
        ],
        { duration: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      );
    } else {
      anim = modalEl.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(0.94)' }
        ],
        { duration: 190, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      );
    }

    closingAnim = anim;
    anim.onfinish = () => {
      if (closingAnim === anim) closingAnim = null;
      anim.cancel();
      finish();
    };
  }

  /* ========================================================================
     Event Bindings
     ======================================================================== */

  function bindEvents() {
    // Open Calendar Detail
    dom.widgetCalendar.addEventListener('click', () => {
      if (homeEditMode) toggleHomeEditMode(false);
      const today = new Date();
      calViewYear = today.getFullYear();
      calViewMonth = today.getMonth();
      calSelectedKey = formatDateKey(today);
      renderCalendarModal();
      openModalFromElement('modal-calendar', dom.widgetCalendar);
    });

    // Open Weather Detail
    dom.widgetWeather.addEventListener('click', () => {
      if (homeEditMode) toggleHomeEditMode(false);
      renderWeatherModal(weatherData);
      openModalFromElement('modal-weather', dom.widgetWeather);
    });

    // Floating Dock Actions
    dom.btnAddFolder.addEventListener('click', createFolder);
    dom.btnEditMode.addEventListener('click', () => toggleHomeEditMode());
    dom.btnSettings.addEventListener('click', () => {
      if (homeEditMode) toggleHomeEditMode(false);
      renderSettingsModal();
      openModalFromElement('modal-settings', dom.btnSettings);
    });

    // Close Modal Triggers
    dom.overlayBackdrop.addEventListener('click', () => {
      if (!dom.modalSite.hidden) closeSiteEditorBackToFolder();
      else closeActiveModal();
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeActiveModal);
    });

    document.querySelectorAll('[data-close-site-modal]').forEach((btn) => {
      btn.addEventListener('click', closeSiteEditorBackToFolder);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.modalSite.hidden) closeSiteEditorBackToFolder();
        else if (activeModalId) closeActiveModal();
        else if (homeEditMode) toggleHomeEditMode(false);
      }
    });

    // Click empty stage area to exit home edit mode
    dom.stage.addEventListener('click', (e) => {
      if (homeEditMode && e.target === dom.stage) {
        toggleHomeEditMode(false);
      }
    });

    // Folder Modal: Rename, Edit Mode, Delete Folder
    const commitFolderName = () => {
      const folder = state.folders.find((f) => f.id === activeFolderId);
      if (!folder) return;
      const next = dom.folderModalTitle.value.trim() || '未命名文件夹';
      if (folder.name !== next) {
        folder.name = next;
        dom.folderModalTitle.value = next;
        saveState();
        renderFolders();
      }
    };
    dom.folderModalTitle.addEventListener('blur', commitFolderName);
    dom.folderModalTitle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        dom.folderModalTitle.blur();
      }
    });

    dom.btnFolderEdit.addEventListener('click', () => {
      folderEditMode = !folderEditMode;
      dom.btnFolderEdit.setAttribute('aria-pressed', String(folderEditMode));
      dom.btnFolderDelete.hidden = !folderEditMode;
      renderFolderSites();
    });

    dom.btnFolderDelete.addEventListener('click', () => {
      if (activeFolderId) deleteFolder(activeFolderId);
    });

    // Live auto-match site name & icon as URL is entered
    dom.siteUrlInput.addEventListener('input', () => {
      clearTimeout(previewDebounce);
      const inferred = inferSiteMeta(dom.siteUrlInput.value);
      if (inferred.host && !siteNameManuallyEdited) {
        dom.siteNameInput.value = inferred.name;
      }
      previewDebounce = setTimeout(() => updateSitePreview(true), 160);
    });

    dom.siteNameInput.addEventListener('input', () => {
      siteNameManuallyEdited = dom.siteNameInput.value.trim().length > 0;
      updateSitePreview(false);
    });

    // Site Form Submit & Delete
    dom.siteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!editingSiteCtx) return;
      const inferred = inferSiteMeta(dom.siteUrlInput.value);
      const url = inferred.url;
      if (!url || !inferred.host) {
        showToast('请输入有效的网址，例如 github.com');
        dom.siteUrlInput.focus();
        return;
      }
      const name = dom.siteNameInput.value.trim() || inferred.name || inferred.host;
      const targetFolderId = dom.siteFolderSelect.value;

      const sourceFolder = state.folders.find((f) => f.id === editingSiteCtx.folderId);
      const targetFolder = state.folders.find((f) => f.id === targetFolderId);
      if (!targetFolder) return;

      const isEdit = Boolean(editingSiteCtx.siteId);

      if (isEdit && sourceFolder) {
        const idx = sourceFolder.sites.findIndex((s) => s.id === editingSiteCtx.siteId);
        if (idx >= 0) {
          const updated = {
            ...sourceFolder.sites[idx],
            name,
            url,
            color: selectedSiteColor
          };
          if (sourceFolder.id === targetFolder.id) {
            sourceFolder.sites[idx] = updated;
          } else {
            sourceFolder.sites.splice(idx, 1);
            targetFolder.sites.push(updated);
          }
        }
      } else {
        targetFolder.sites.push({
          id: uid('site'),
          name,
          url,
          color: siteColorManuallyPicked ? selectedSiteColor : (inferred.color || selectedSiteColor)
        });
      }

      saveState();
      renderFolders();
      closeSiteEditorBackToFolder();
      showToast(isEdit ? '已更新网站' : `已添加「${name}」`);
    });

    dom.btnSiteDelete.addEventListener('click', () => {
      if (!editingSiteCtx || !editingSiteCtx.siteId) return;
      const folder = state.folders.find((f) => f.id === editingSiteCtx.folderId);
      if (folder) {
        folder.sites = folder.sites.filter((s) => s.id !== editingSiteCtx.siteId);
        saveState();
        renderFolders();
      }
      closeSiteEditorBackToFolder();
      showToast('已删除网站');
    });

    // Calendar Navigation & Notes
    dom.calPrevMonth.addEventListener('click', () => {
      calViewMonth -= 1;
      if (calViewMonth < 0) {
        calViewMonth = 11;
        calViewYear -= 1;
      }
      renderCalendarModal();
    });

    dom.calNextMonth.addEventListener('click', () => {
      calViewMonth += 1;
      if (calViewMonth > 11) {
        calViewMonth = 0;
        calViewYear += 1;
      }
      renderCalendarModal();
    });

    dom.calTodayBtn.addEventListener('click', () => {
      const today = new Date();
      calViewYear = today.getFullYear();
      calViewMonth = today.getMonth();
      calSelectedKey = formatDateKey(today);
      renderCalendarModal();
    });

    dom.calNoteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = dom.calNoteInput.value.trim();
      if (!text) return;
      if (!state.notes[calSelectedKey]) state.notes[calSelectedKey] = [];
      state.notes[calSelectedKey].push({ id: uid('note'), text, done: false });
      dom.calNoteInput.value = '';
      saveState();
      renderCalendarModal();
    });

    // Weather City Search, Geolocation & Refresh
    let searchDebounce = null;
    dom.weatherCitySearch.addEventListener('input', () => {
      const q = dom.weatherCitySearch.value.trim();
      clearTimeout(searchDebounce);
      if (!q) {
        dom.weatherSearchResults.hidden = true;
        return;
      }
      searchDebounce = setTimeout(async () => {
        try {
          const results = await window.WeatherService.searchCities(q);
          if (!results.length) {
            dom.weatherSearchResults.innerHTML = `<div class="weather-search-item"><span class="weather-search-sub">未找到相关城市</span></div>`;
          } else {
            dom.weatherSearchResults.innerHTML = '';
            results.forEach((city) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'weather-search-item';
              btn.innerHTML = `<span>${city.name}</span><span class="weather-search-sub">${city.sub}</span>`;
              btn.addEventListener('click', async () => {
                state.location = city;
                saveState();
                dom.weatherCitySearch.value = '';
                dom.weatherSearchResults.hidden = true;
                showToast(`已切换至 ${city.name}`);
                await initWeather(true);
              });
              dom.weatherSearchResults.appendChild(btn);
            });
          }
          dom.weatherSearchResults.hidden = false;
        } catch {
          dom.weatherSearchResults.hidden = true;
        }
      }, 300);
    });

    dom.btnWeatherLocate.addEventListener('click', () => {
      if (!navigator.geolocation) {
        showToast('浏览器不支持定位');
        return;
      }
      showToast('正在获取位置...');
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          state.location = {
            name: '当前位置',
            sub: `${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°`,
            lat: pos.coords.latitude,
            lon: pos.coords.longitude
          };
          saveState();
          await initWeather(true);
          showToast('已更新当前位置天气');
        },
        () => showToast('无法获取定位，请手动搜索城市'),
        { timeout: 6000 }
      );
    });

    dom.btnWeatherRefresh.addEventListener('click', async () => {
      showToast('正在刷新天气...');
      await initWeather(true);
      showToast('天气已更新');
    });

    // Settings Controls
    dom.bgColorPicker.addEventListener('input', (e) => {
      setSolidBgColor(e.target.value);
      dom.bgPresets.querySelectorAll('.bg-preset-btn').forEach((b) => b.classList.remove('active'));
    });

    dom.bgHexInput.addEventListener('change', () => {
      let val = dom.bgHexInput.value.trim();
      if (!val.startsWith('#')) val = `#${val}`;
      if (hexToRgb(val)) {
        setSolidBgColor(val);
        renderSettingsModal();
      } else {
        dom.bgHexInput.value = state.bgColor;
      }
    });

    dom.toggleNewTab.addEventListener('change', () => {
      state.openInNewTab = dom.toggleNewTab.checked;
      saveState();
      renderFolders();
    });

    dom.toggleSmoothSecond.addEventListener('change', () => {
      state.smoothSecond = dom.toggleSmoothSecond.checked;
      saveState();
      startClock();
    });

    // Backup Export / Import / Reset
    dom.btnExportData.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `liquid-glass-newtab-backup-${formatDateKey(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('配置已导出');
    });

    dom.btnImportData.addEventListener('click', () => dom.importFileInput.click());

    dom.importFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed.folders)) throw new Error('Invalid');
        state = { ...getDefaultState(), ...parsed };
        saveState();
        applyThemeFromColor(state.bgColor);
        renderFolders();
        renderSettingsModal();
        initWeather(true);
        showToast('配置已导入');
      } catch {
        showToast('配置文件格式不正确');
      } finally {
        dom.importFileInput.value = '';
      }
    });

    dom.btnResetData.addEventListener('click', () => {
      if (!window.confirm('确定恢复所有默认文件夹、背景色与设置吗？')) return;
      state = getDefaultState();
      saveState();
      applyThemeFromColor(state.bgColor);
      renderFolders();
      renderSettingsModal();
      initWeather(true);
      showToast('已恢复默认配置');
    });
  }

  /* ========================================================================
     Bootstrap (Zero-wait Synchronous Render)
     ======================================================================== */

  function init() {
    applyThemeFromColor(state.bgColor);
    buildClockTicks();
    startClock();
    renderFolders();
    bindEvents();
    initWeather(false);
    hydrateFromChromeStorage();
  }

  init();
})();
