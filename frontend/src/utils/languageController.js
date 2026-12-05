import i18n, { ensureLanguageLoaded } from '../i18n/config';
import { normalizeLanguage, SUPPORTED_LANGUAGES } from './localizationHelper';

const REGIONAL_FONT_QUERIES = {
  te: 'Noto+Sans+Telugu:wght@400;500;600;700;800',
  hi: 'Noto+Sans+Devanagari:wght@400;500;600;700;800',
  mr: 'Noto+Sans+Devanagari:wght@400;500;600;700;800',
  ta: 'Noto+Sans+Tamil:wght@400;500;600;700;800',
  ml: 'Noto+Sans+Malayalam:wght@400;500;600;700;800',
  kn: 'Noto+Sans+Kannada:wght@400;500;600;700;800',
  or: 'Noto+Sans+Oriya:wght@400;500;600;700;800',
};

export function ensureRegionalFontLoaded(langCode) {
  if (typeof document === 'undefined') return;
  const clean = normalizeLanguage(langCode);
  const familyQuery = REGIONAL_FONT_QUERIES[clean];
  if (!familyQuery) return;
  const linkId = `agrishield-font-${clean}`;
  if (document.getElementById(linkId)) return;
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${familyQuery}&display=swap`;
  document.head.appendChild(link);
}

export const EXPLICIT_LANG_KEY = 'agrishield_lang_explicit';
export const PREFERRED_LANGS_KEY = 'agrishield_preferred_languages';

/**
 * Apply and persist any of the 8 supported AgriShield languages globally across all portals.
 * Uses a single atomic workflow so i18next, document.lang, localStorage, and backend profile stay in sync.
 */
export async function applyAppLanguage(
  langCode,
  { user = null, updateProfile = null, markExplicit = true, syncPool = true } = {}
) {
  const clean = normalizeLanguage(langCode);

  if (typeof document !== 'undefined') {
    document.documentElement.lang = clean;
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('i18nextLng', clean);
    if (markExplicit) {
      localStorage.setItem(EXPLICIT_LANG_KEY, clean);
    }
  }

  await ensureLanguageLoaded(clean);
  ensureRegionalFontLoaded(clean);
  await i18n.changeLanguage(clean);

  // Maintain 1-to-3 preferred quick-access languages pool when desired
  let nextPool = ['en', clean].filter((v, idx, arr) => arr.indexOf(v) === idx);
  if (syncPool && typeof localStorage !== 'undefined') {
    try {
      const existing = JSON.parse(localStorage.getItem(PREFERRED_LANGS_KEY) || '[]');
      if (Array.isArray(existing) && existing.length > 0) {
        if (existing.includes(clean)) {
          nextPool = existing.slice(0, 3);
        } else if (existing.length < 3) {
          nextPool = [clean, ...existing];
        } else {
          const nonEn = existing.filter((c) => c !== 'en');
          nextPool = ['en', clean, nonEn[0] || existing[1]].filter((v, idx, arr) => arr.indexOf(v) === idx);
        }
      }
      localStorage.setItem(PREFERRED_LANGS_KEY, JSON.stringify(nextPool));
    } catch (_) {}
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrishield-language-changed', { detail: { language: clean } }));
    window.dispatchEvent(new CustomEvent('agrishield-preferred-languages-updated', { detail: { languages: nextPool } }));
  }

  if (user && typeof updateProfile === 'function') {
    updateProfile({
      preferred_language: clean,
      preferred_languages: nextPool,
    }).catch(() => {});
  }

  return clean;
}

/**
 * Determine if the active normalized code is a supported regional language
 */
export function getActiveLanguageCode(lang) {
  return normalizeLanguage(lang || i18n.language || 'en');
}

export { SUPPORTED_LANGUAGES };
