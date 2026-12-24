/**
 * Real-time Weather Service via Open-Meteo (No API Key Required)
 * Stale-while-revalidate caching for instant New Tab rendering + crisp SVG icons
 */
window.WeatherService = (() => {
  'use strict';

  const CACHE_KEY = 'lg_weather_cache_v1';
  const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

  const DEFAULT_LOCATION = {
    name: '福州',
    sub: '中国 · 福建',
    lat: 26.0745,
    lon: 119.2965
  };

  const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function interpretWMO(code, isDay = 1) {
    if (code === 0) return { text: isDay ? '晴' : '晴夜', sky: isDay ? 'clear' : 'night', icon: isDay ? 'sun' : 'moon' };
    if (code === 1 || code === 2) return { text: '多云', sky: isDay ? 'partly' : 'night', icon: isDay ? 'partly' : 'night-cloud' };
    if (code === 3) return { text: '阴', sky: isDay ? 'cloudy' : 'night', icon: 'cloud' };
    if (code === 45 || code === 48) return { text: '雾', sky: 'mist', icon: 'mist' };
    if ([51, 53, 55, 56, 57].includes(code)) return { text: '毛毛雨', sky: 'rain', icon: 'drizzle' };
    if ([61, 63, 80, 81].includes(code)) return { text: '小到中雨', sky: 'rain', icon: 'rain' };
    if ([65, 66, 67, 82].includes(code)) return { text: '大雨', sky: 'rain', icon: 'rain' };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { text: '雪', sky: 'snow', icon: 'snow' };
    if ([95, 96, 99].includes(code)) return { text: '雷阵雨', sky: 'storm', icon: 'storm' };
    return { text: '多云', sky: 'cloudy', icon: 'cloud' };
  }

  function getWeatherSVG(iconType, size = 24) {
    const s = size;
    switch (iconType) {
      case 'sun':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <defs>
            <linearGradient id="sunG" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FFE066"/>
              <stop offset="100%" stop-color="#FF9F1A"/>
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="16" fill="url(#sunG)"/>
        </svg>`;

      case 'moon':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M41.5 39.2A16.5 16.5 0 0 1 24.8 18.5a16.5 16.5 0 1 0 21.7 21.7c-1.6-.4-3.3-.6-5-1Z" fill="#FDE68A"/>
        </svg>`;

      case 'partly':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <circle cx="40" cy="24" r="11" fill="#FFB82E"/>
          <path d="M20 46h24a10 10 0 0 0 1.4-19.9A13 13 0 0 0 20.5 28 9 9 0 0 0 20 46Z" fill="#FFFFFF" fill-opacity="0.96"/>
        </svg>`;

      case 'night-cloud':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M45 25a9 9 0 0 1-11-11 9.5 9.5 0 1 0 11 11Z" fill="#FDE68A"/>
          <path d="M18 47h26a9.5 9.5 0 0 0 1.2-18.9A12.5 12.5 0 0 0 21 30a8.5 8.5 0 0 0-3 17Z" fill="#FFFFFF" fill-opacity="0.92"/>
        </svg>`;

      case 'mist':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M17 40h28a10 10 0 0 0 1.4-19.9A13.5 13.5 0 0 0 20.5 22 9 9 0 0 0 17 40Z" fill="#FFFFFF" fill-opacity="0.95"/>
          <rect x="14" y="45" width="30" height="3.6" rx="1.8" fill="#FFFFFF" fill-opacity="0.88"/>
          <rect x="22" y="52" width="26" height="3.6" rx="1.8" fill="#FFFFFF" fill-opacity="0.72"/>
        </svg>`;

      case 'drizzle':
      case 'rain':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M17 39h28a10 10 0 0 0 1.4-19.9A13.5 13.5 0 0 0 20.5 21 9 9 0 0 0 17 39Z" fill="#FFFFFF" fill-opacity="0.95"/>
          <path d="M23 45l-3 8M33 45l-3 8M43 45l-3 8" stroke="#60B6FF" stroke-width="3.2" stroke-linecap="round"/>
        </svg>`;

      case 'storm':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M17 38h28a10 10 0 0 0 1.4-19.9A13.5 13.5 0 0 0 20.5 20 9 9 0 0 0 17 38Z" fill="#FFFFFF" fill-opacity="0.94"/>
          <path d="M33 39l-6 10h6l-3 9 11-13h-6l4-6h-6Z" fill="#FFD43B"/>
        </svg>`;

      case 'snow':
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M17 39h28a10 10 0 0 0 1.4-19.9A13.5 13.5 0 0 0 20.5 21 9 9 0 0 0 17 39Z" fill="#FFFFFF" fill-opacity="0.96"/>
          <circle cx="22" cy="48" r="2.6" fill="#E2F1FF"/>
          <circle cx="32" cy="51" r="2.6" fill="#E2F1FF"/>
          <circle cx="42" cy="48" r="2.6" fill="#E2F1FF"/>
        </svg>`;

      case 'cloud':
      default:
        return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none">
          <path d="M17 44h28a10.5 10.5 0 0 0 1.5-20.9A14 14 0 0 0 19.8 25 9.5 9.5 0 0 0 17 44Z" fill="#FFFFFF" fill-opacity="0.95"/>
        </svg>`;
    }
  }

  function formatDayLabel(dateStr, index) {
    if (index === 0) return '今天';
    if (index === 1) return '明天';
    const d = new Date(`${dateStr}T12:00:00`);
    return WEEKDAYS_CN[d.getDay()] || '';
  }

  function createFallbackWeather(location) {
    const now = new Date();
    const daily = [];
    const sample = [
      { max: 19, min: 15, code: 45 },
      { max: 16, min: 8, code: 61 },
      { max: 10, min: 5, code: 0 },
      { max: 10, min: 5, code: 0 },
      { max: 13, min: 10, code: 0 },
      { max: 14, min: 12, code: 61 },
      { max: 18, min: 10, code: 2 }
    ];
    for (let i = 0; i < 7; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      daily.push({
        date: iso,
        label: formatDayLabel(iso, i),
        max: sample[i].max,
        min: sample[i].min,
        code: sample[i].code
      });
    }
    const hourly = [];
    for (let h = 0; h < 12; h++) {
      const hr = (now.getHours() + h) % 24;
      hourly.push({
        label: h === 0 ? '现在' : `${String(hr).padStart(2, '0')}时`,
        temp: Math.round(17 + Math.sin(h / 2) * 2),
        code: h < 3 ? 45 : 2,
        isDay: hr >= 6 && hr < 19 ? 1 : 0
      });
    }
    return {
      location,
      current: {
        temp: 17,
        apparent: 16,
        humidity: 76,
        windSpeed: 11,
        precipitation: 0,
        uvIndex: 2.1,
        code: 45,
        isDay: 1
      },
      sunrise: '06:48',
      sunset: '17:22',
      daily,
      hourly,
      updatedAt: Date.now(),
      isFallback: true
    };
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota error
    }
  }

  function isCacheFresh(cached, location) {
    if (!cached || !cached.location) return false;
    const sameCoords =
      Math.abs(cached.location.lat - location.lat) < 0.05 &&
      Math.abs(cached.location.lon - location.lon) < 0.05;
    if (!sameCoords) return false;
    return Date.now() - (cached.updatedAt || 0) < CACHE_TTL_MS && !cached.isFallback;
  }

  async function fetchWeather(location = DEFAULT_LOCATION) {
    const params = new URLSearchParams({
      latitude: String(location.lat),
      longitude: String(location.lon),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
      hourly: 'temperature_2m,weather_code,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max',
      timezone: 'auto',
      forecast_days: '7'
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();

      const daily = (json.daily.time || []).slice(0, 7).map((dateStr, idx) => ({
        date: dateStr,
        label: formatDayLabel(dateStr, idx),
        max: Math.round(json.daily.temperature_2m_max[idx]),
        min: Math.round(json.daily.temperature_2m_min[idx]),
        code: json.daily.weather_code[idx]
      }));

      // Extract next 16 hours starting from current local hour
      const currentTimeStr = json.current?.time || '';
      const currentHourPrefix = currentTimeStr.slice(0, 13);
      const hourlyTimes = json.hourly?.time || [];
      let startIdx = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
      if (startIdx < 0) startIdx = 0;

      const hourly = [];
      for (let i = startIdx; i < Math.min(startIdx + 16, hourlyTimes.length); i++) {
        const hh = hourlyTimes[i].slice(11, 13);
        hourly.push({
          label: i === startIdx ? '现在' : `${hh}时`,
          temp: Math.round(json.hourly.temperature_2m[i]),
          code: json.hourly.weather_code[i],
          isDay: json.hourly.is_day ? json.hourly.is_day[i] : 1
        });
      }

      const sunriseRaw = json.daily.sunrise?.[0] || '';
      const sunsetRaw = json.daily.sunset?.[0] || '';

      const payload = {
        location,
        current: {
          temp: Math.round(json.current.temperature_2m),
          apparent: Math.round(json.current.apparent_temperature),
          humidity: Math.round(json.current.relative_humidity_2m),
          windSpeed: Math.round(json.current.wind_speed_10m),
          precipitation: Number((json.current.precipitation || 0).toFixed(1)),
          uvIndex: Number((json.daily.uv_index_max?.[0] ?? 0).toFixed(1)),
          code: json.current.weather_code,
          isDay: json.current.is_day
        },
        sunrise: sunriseRaw.slice(11, 16) || '--:--',
        sunset: sunsetRaw.slice(11, 16) || '--:--',
        daily,
        hourly,
        updatedAt: Date.now(),
        isFallback: false
      };

      saveCache(payload);
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  async function searchCities(query) {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const params = new URLSearchParams({
      name: trimmed,
      count: '6',
      language: 'zh',
      format: 'json'
    });
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((item) => ({
      name: item.name,
      sub: [item.country, item.admin1].filter(Boolean).join(' · '),
      lat: item.latitude,
      lon: item.longitude
    }));
  }

  return {
    DEFAULT_LOCATION,
    interpretWMO,
    getWeatherSVG,
    loadCache,
    isCacheFresh,
    createFallbackWeather,
    fetchWeather,
    searchCities
  };
})();
