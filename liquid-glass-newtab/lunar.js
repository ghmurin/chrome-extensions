/**
 * Ultra-lightweight Chinese Lunar Calendar & Festival Utility
 * Powered by Chrome's native ICU Intl.DateTimeFormat (zero lookup tables, instant load)
 */
window.LunarCalendar = (() => {
  'use strict';

  const LUNAR_DAYS = [
    '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];

  const MONTH_MAP = {
    '1': '正月', '2': '二月', '3': '三月', '4': '四月', '5': '五月', '6': '六月',
    '7': '七月', '8': '八月', '9': '九月', '10': '十月', '11': '冬月', '12': '腊月',
    '正月': '正月', '二月': '二月', '三月': '三月', '四月': '四月', '五月': '五月',
    '六月': '六月', '七月': '七月', '八月': '八月', '九月': '九月', '十月': '十月',
    '十一月': '冬月', '十二月': '腊月', '冬月': '冬月', '腊月': '腊月'
  };

  const SOLAR_FESTIVALS = {
    '1-1': '元旦',
    '2-14': '情人节',
    '3-8': '妇女节',
    '5-1': '劳动节',
    '6-1': '儿童节',
    '10-1': '国庆节',
    '12-25': '圣诞节'
  };

  const LUNAR_FESTIVALS = {
    '正月-初一': '春节',
    '正月-十五': '元宵',
    '五月-初五': '端午',
    '七月-初七': '七夕',
    '八月-十五': '中秋',
    '九月-初九': '重阳',
    '腊月-初八': '腊八'
  };

  let formatter = null;
  try {
    formatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch {
    formatter = null;
  }

  const cache = new Map();

  function getLunarInfo(date) {
    const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    if (cache.has(key)) return cache.get(key);

    const solarKey = `${date.getMonth() + 1}-${date.getDate()}`;
    const solarFest = SOLAR_FESTIVALS[solarKey] || '';

    if (!formatter) {
      const fallback = {
        yearName: '',
        monthName: '',
        dayName: '',
        label: solarFest || '',
        fullText: '',
        isFestival: Boolean(solarFest)
      };
      cache.set(key, fallback);
      return fallback;
    }

    const parts = formatter.formatToParts(date);
    let yearName = '';
    let rawMonth = '';
    let rawDay = '';

    for (const p of parts) {
      if (p.type === 'yearName') yearName = p.value;
      else if (p.type === 'month') rawMonth = p.value;
      else if (p.type === 'day') rawDay = p.value;
    }

    const isLeap = rawMonth.startsWith('闰');
    const cleanMonth = rawMonth.replace(/^闰/, '');
    const normalizedMonth = MONTH_MAP[cleanMonth] || cleanMonth;
    const monthName = isLeap ? `闰${normalizedMonth}` : normalizedMonth;
    const dayNum = parseInt(rawDay, 10);
    const dayName = LUNAR_DAYS[dayNum] || rawDay;

    let lunarFest = isLeap ? '' : (LUNAR_FESTIVALS[`${normalizedMonth}-${dayName}`] || '');

    // Check Chinese New Year's Eve (除夕): tomorrow is 正月-初一
    if (!lunarFest && normalizedMonth === '腊月' && dayNum >= 29) {
      const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      const tParts = formatter.formatToParts(tomorrow);
      const tMonth = tParts.find((p) => p.type === 'month')?.value || '';
      const tDay = parseInt(tParts.find((p) => p.type === 'day')?.value || '0', 10);
      if ((tMonth === '正月' || tMonth === '1') && tDay === 1) {
        lunarFest = '除夕';
      }
    }

    const festival = lunarFest || solarFest;
    const label = festival || (dayNum === 1 ? monthName : dayName);
    const fullText = `${yearName ? `${yearName}年 ` : ''}农历${monthName}${dayName}${festival ? ` · ${festival}` : ''}`;

    const info = {
      yearName,
      monthName,
      dayName,
      festival,
      label,
      fullText,
      isFestival: Boolean(festival)
    };

    cache.set(key, info);
    return info;
  }

  return { getLunarInfo };
})();
