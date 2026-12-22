import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import hi from './locales/hi.json';
import es from './locales/es.json';
import ar from './locales/ar.json';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', shortLabel: 'EN', dir: 'ltr', nativeName: 'English' },
  { code: 'hi', label: 'Hindi', shortLabel: 'HI', dir: 'ltr', nativeName: 'हिन्दी' },
  { code: 'es', label: 'Spanish', shortLabel: 'ES', dir: 'ltr', nativeName: 'Español' },
  { code: 'ar', label: 'Arabic', shortLabel: 'AR', dir: 'rtl', nativeName: 'العربية' },
];

const SUPPORTED_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));
export const RTL_LANGUAGES = new Set(['ar', 'he', 'ur', 'fa']);

export const detectInitialLanguage = () => {
  if (typeof window === 'undefined') return 'en';

  const saved = window.localStorage.getItem('skillbridge_lang');
  if (saved && SUPPORTED_CODES.has(saved)) {
    return saved;
  }

  const browserLangs = Array.isArray(window.navigator?.languages) && window.navigator.languages.length
    ? window.navigator.languages
    : [window.navigator?.language || 'en'];

  for (const raw of browserLangs) {
    const base = String(raw || '').split('-')[0].toLowerCase();
    if (SUPPORTED_CODES.has(base)) {
      return base;
    }
  }

  return 'en';
};

export const applyDocumentDirection = (langCode) => {
  if (typeof document === 'undefined') return 'ltr';
  const base = String(langCode || 'en').split('-')[0].toLowerCase();
  const dir = RTL_LANGUAGES.has(base) ? 'rtl' : 'ltr';
  document.documentElement.dir = dir;
  document.documentElement.lang = base;
  return dir;
};

const initialLanguage = detectInitialLanguage();
applyDocumentDirection(initialLanguage);

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    es: { translation: es },
    ar: { translation: ar },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

i18n.on('languageChanged', (nextLang) => {
  const base = String(nextLang || 'en').split('-')[0].toLowerCase();
  if (typeof window !== 'undefined' && SUPPORTED_CODES.has(base)) {
    window.localStorage.setItem('skillbridge_lang', base);
  }
  applyDocumentDirection(base);
});

export default i18n;
