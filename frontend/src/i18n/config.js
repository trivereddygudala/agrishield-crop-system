import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import landingEn from './generated/landing-en.js';

const SUPPORTED_LNGS = ['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'or'];

const LOCALE_LOADERS = {
  en: () => import('./generated/en.js'),
  te: () => import('./generated/te.js'),
  hi: () => import('./generated/hi.js'),
  ta: () => import('./generated/ta.js'),
  kn: () => import('./generated/kn.js'),
  ml: () => import('./generated/ml.js'),
  mr: () => import('./generated/mr.js'),
  or: () => import('./generated/or.js'),
};

const normalizeCode = (raw) => {
  const short = String(raw || 'en').split('-')[0].toLowerCase().trim();
  return SUPPORTED_LNGS.includes(short) ? short : 'en';
};

const loadedFullLocales = new Set();
const pendingLocaleLoads = new Map();

export async function ensureLanguageLoaded(rawLang) {
  const clean = normalizeCode(rawLang);
  if (loadedFullLocales.has(clean)) return;
  if (pendingLocaleLoads.has(clean)) return pendingLocaleLoads.get(clean);

  const loader = LOCALE_LOADERS[clean] || LOCALE_LOADERS.en;
  const promise = loader()
    .then((mod) => {
      const dict = mod?.default || mod || {};
      i18n.addResourceBundle(clean, 'translation', dict, true, true);
      loadedFullLocales.add(clean);
      i18n.emit('loaded', { [clean]: { translation: true } });
    })
    .finally(() => {
      pendingLocaleLoads.delete(clean);
    });

  pendingLocaleLoads.set(clean, promise);
  return promise;
}

const dynamicLocaleBackend = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    const clean = normalizeCode(language);
    ensureLanguageLoaded(clean)
      .then(() => {
        const bundle = i18n.getResourceBundle(clean, 'translation') || {};
        callback(null, bundle);
      })
      .catch((err) => callback(err, null));
  },
};

i18n
  .use(dynamicLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: landingEn },
    },
    fallbackLng: 'en',
    load: 'languageOnly',
    cleanCode: true,
    supportedLngs: SUPPORTED_LNGS,
    nonExplicitSupportedLngs: true,
    interpolation: {
      escapeValue: false, // React already escapes XSS
    },
    detection: {
      order: ['localStorage', 'sessionStorage', 'navigator'],
      caches: ['localStorage', 'sessionStorage'],
    },
    react: {
      useSuspense: false,
      bindI18n: 'languageChanged loaded',
    },
  });

const origChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = async (lng, ...rest) => {
  await ensureLanguageLoaded(lng);
  return origChangeLanguage(lng, ...rest);
};

// Preload full dictionary dynamically immediately when opening any non-landing route or non-English locale
if (typeof window !== 'undefined') {
  const initialLng = normalizeCode(i18n.language);
  const onLanding = window.location.pathname === '/' || window.location.pathname === '';

  if (initialLng !== 'en') {
    ensureLanguageLoaded(initialLng);
  } else if (!onLanding) {
    ensureLanguageLoaded('en');
  }
}

export default i18n;
