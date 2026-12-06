/**
 * AgriShield Date & Time Utilities
 * Provides accurate UTC-to-IST parsing, relative timeAgo calculation, Google Messages native formatting,
 * and full 8-language localized date strings (en, te, hi, ta, kn, ml, mr, or).
 */

const LOCALE_MAP = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  mr: 'mr-IN',
  or: 'or-IN',
};

const RELATIVE_TIME_TERMS = {
  en: { justNow: 'Just now', mAgo: (m) => `${m}m ago`, hAgo: (h) => `${h}h ago`, dAgo: (d) => `${d}d ago`, min: 'min', today: 'Today', yesterday: 'Yesterday' },
  te: { justNow: 'ఇప్పుడే', mAgo: (m) => `${m} నిమి క్రితం`, hAgo: (h) => `${h} గం క్రితం`, dAgo: (d) => `${d} రోజుల క్రితం`, min: 'నిమి', today: 'ఈ రోజు', yesterday: 'నిన్న' },
  hi: { justNow: 'अभी', mAgo: (m) => `${m} मि पहले`, hAgo: (h) => `${h} घं पहले`, dAgo: (d) => `${d} दिन पहले`, min: 'मिनट', today: 'आज', yesterday: 'कल' },
  ta: { justNow: 'இப்போது', mAgo: (m) => `${m} நிமி முன்பு`, hAgo: (h) => `${h} ம முன்பு`, dAgo: (d) => `${d} நா முன்பு`, min: 'நிமி', today: 'இன்று', yesterday: 'நேற்று' },
  kn: { justNow: 'ಈಗಲೇ', mAgo: (m) => `${m} ನಿಮಿ ಹಿಂದೆ`, hAgo: (h) => `${h} ಗಂ ಹಿಂದೆ`, dAgo: (d) => `${d} ದಿನ ಹಿಂದೆ`, min: 'ನಿಮಿ', today: 'ಇಂದು', yesterday: 'ನಿನ್ನೆ' },
  ml: { justNow: 'ഇപ്പോൾ', mAgo: (m) => `${m} മി മുൻപ്`, hAgo: (h) => `${h} മ മുൻപ്`, dAgo: (d) => `${d} ദി മുൻപ്`, min: 'മിനിറ്റ്', today: 'ഇന്ന്', yesterday: 'ഇന്നലെ' },
  mr: { justNow: 'आत्ताच', mAgo: (m) => `${m} मि आधी`, hAgo: (h) => `${h} ता आधी`, dAgo: (d) => `${d} दि आधी`, min: 'मिनिटे', today: 'आज', yesterday: 'काल' },
  or: { justNow: 'ଏବେ', mAgo: (m) => `${m} ମି ପୂର୍ବେ`, hAgo: (h) => `${h} ଘ ପୂର୍ବେ`, dAgo: (d) => `${d} ଦି ପୂର୍ବେ`, min: 'ମିନିଟ୍', today: 'ଆଜି', yesterday: 'ଗତକାଲି' },
};

function resolveLangKey(langOrBool) {
  if (langOrBool === true) return 'te';
  if (!langOrBool || langOrBool === false) {
    if (typeof localStorage !== 'undefined') {
      const saved = (localStorage.getItem('i18nextLng') || 'en').split('-')[0].toLowerCase();
      if (LOCALE_MAP[saved]) return saved;
    }
    return 'en';
  }
  const code = String(langOrBool).split('-')[0].toLowerCase();
  return LOCALE_MAP[code] ? code : 'en';
}

/**
 * Universal date parser that handles UTC timestamps stored in MongoDB
 * without trailing 'Z', epoch numbers, or timezone offsets.
 */
export function parseServerDate(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;

  if (typeof dateInput === 'object' && dateInput.$date) {
    return parseServerDate(dateInput.$date);
  }

  if (typeof dateInput === 'number') {
    return new Date(dateInput < 1e11 ? dateInput * 1000 : dateInput);
  }

  let s = String(dateInput).trim();
  if (!s) return null;

  if (/^\d{10,13}$/.test(s)) {
    const num = Number(s);
    return new Date(num < 1e11 ? num * 1000 : num);
  }

  if (!s.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(s)) {
    s = s.replace(' ', 'T') + 'Z';
  }

  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date(dateInput) : d;
}

/**
 * Helper to obtain standardized YYYY-MM-DD date key in Indian Standard Time (Asia/Kolkata)
 */
export function getISTDateKey(dateInput) {
  const d = parseServerDate(dateInput);
  if (!d || isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

/**
 * Returns human-readable relative time string in all 8 supported languages
 */
export function timeAgo(dateInput, langOrIsTe = false) {
  const lang = resolveLangKey(langOrIsTe);
  const terms = RELATIVE_TIME_TERMS[lang] || RELATIVE_TIME_TERMS.en;
  const date = parseServerDate(dateInput);
  if (!date || isNaN(date.getTime())) return terms.justNow;

  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 45) return terms.justNow;
  if (diffSec < 3600) return terms.mAgo(Math.floor(diffSec / 60));
  if (diffSec < 86400) return terms.hAgo(Math.floor(diffSec / 3600));
  if (diffSec < 604800) return terms.dAgo(Math.floor(diffSec / 86400));

  return date.toLocaleDateString(LOCALE_MAP[lang] || 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Format timestamp in Google Messages native style across all 8 languages
 */
export function formatGoogleMessagesTime(dateInput, langOrIsTe = false) {
  if (!dateInput) return '';
  const d = parseServerDate(dateInput);
  if (!d || isNaN(d.getTime())) return '';

  const lang = resolveLangKey(langOrIsTe);
  const terms = RELATIVE_TIME_TERMS[lang] || RELATIVE_TIME_TERMS.en;
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000));
  const diffMin = Math.floor(diffSec / 60);

  if (diffSec < 60) return terms.justNow;
  if (diffMin < 60) return `${diffMin} ${terms.min}`;

  const dateKey = getISTDateKey(d);
  const todayKey = getISTDateKey(now);
  if (dateKey === todayKey) {
    return d.toLocaleTimeString(LOCALE_MAP[lang] || 'en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });
  }

  const yesterday = new Date(now.getTime() - 86400000);
  if (dateKey === getISTDateKey(yesterday)) {
    return terms.yesterday;
  }

  const isCurrentYear = dateKey.slice(0, 4) === todayKey.slice(0, 4);
  return d.toLocaleDateString(LOCALE_MAP[lang] || 'en-IN', {
    month: 'short',
    day: 'numeric',
    year: isCurrentYear ? undefined : 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Format chat stream day dividers in all 8 languages
 */
export function formatChatDayDivider(dateInput, langOrIsTe = false) {
  const lang = resolveLangKey(langOrIsTe);
  const terms = RELATIVE_TIME_TERMS[lang] || RELATIVE_TIME_TERMS.en;
  if (!dateInput) return terms.today;
  const d = parseServerDate(dateInput);
  if (!d || isNaN(d.getTime())) return terms.today;

  const now = new Date();
  const dateKey = getISTDateKey(d);
  const todayKey = getISTDateKey(now);

  if (dateKey === todayKey) return terms.today;
  if (dateKey === getISTDateKey(new Date(now.getTime() - 86400000))) return terms.yesterday;

  const isCurrentYear = dateKey.slice(0, 4) === todayKey.slice(0, 4);
  return d.toLocaleDateString(LOCALE_MAP[lang] || 'en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: isCurrentYear ? undefined : 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Returns localized Indian Standard Time (IST) time-only string (e.g., "11:35 AM IST")
 */
export function formatTimeIST(dateInput = new Date(), withSeconds = false, langOrIsTe = false) {
  const date = parseServerDate(dateInput);
  if (!date || isNaN(date.getTime())) return 'N/A';

  const lang = resolveLangKey(langOrIsTe);
  const formatted = date.toLocaleTimeString(LOCALE_MAP[lang] || 'en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hour12: true,
  });
  return `${formatted} IST`;
}

/**
 * Returns localized Indian Standard Time (IST) date and time format across all 8 languages
 */
export function formatDateTime(dateInput, options = {}, langOrIsTe = false) {
  const date = parseServerDate(dateInput);
  if (!date || isNaN(date.getTime())) return 'N/A';

  const { seconds, showIST, ...intlOverrides } = options || {};
  const lang = resolveLangKey(langOrIsTe);
  const formatted = date.toLocaleString(LOCALE_MAP[lang] || 'en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
    hour12: true,
    ...intlOverrides,
  });
  return showIST ? `${formatted} IST` : formatted;
}
