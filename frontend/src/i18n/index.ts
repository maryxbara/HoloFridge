/**
 * i18n Configuration
 * React i18next setup with all supported languages
 */

import 'intl-pluralrules'; // Polyfill Intl.PluralRules so i18next v4 plural suffixes work on all RN engines
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import { SUPPORTED_LANGUAGES } from '@/config/constants';

// Import translation files
import en from './locales/en.json';
import ua from './locales/ua.json';
import ro from './locales/ro.json';
import pl from './locales/pl.json';
import de from './locales/de.json';
import es from './locales/es.json';
import it from './locales/it.json';
import fr from './locales/fr.json';
import ru from './locales/ru.json';
import lt from './locales/lt.json';
import nl from './locales/nl.json';
import sv from './locales/sv.json';
import da from './locales/da.json';
import fi from './locales/fi.json';
import pt from './locales/pt.json';

const resources = {
  en: { translation: en },
  ua: { translation: ua },
  uk: { translation: ua }, // 'uk' is the ISO 639-1 code for Ukrainian - needed for proper plural rules
  ro: { translation: ro },
  pl: { translation: pl },
  de: { translation: de },
  es: { translation: es },
  it: { translation: it },
  fr: { translation: fr },
  ru: { translation: ru },
  lt: { translation: lt },
  nl: { translation: nl },
  sv: { translation: sv },
  da: { translation: da },
  fi: { translation: fi },
  pt: { translation: pt },
};

/**
 * The language the phone is set to, or null when it is not one we speak.
 *
 * This is a *last resort*, consulted only on a launch where the user has never
 * chosen a language (see `resolveInitialLanguage` in the language store). It is
 * deliberately NOT the value i18next starts on: initialising from the device
 * would show the phone's language for the first few hundred milliseconds of
 * every cold start, before the stored choice has been read back, which is what
 * made the app appear to change language by itself.
 */
export function getDeviceLanguage(): string | null {
  let deviceLanguage = '';
  try {
    const locales = Localization.getLocales();
    if (locales && locales.length > 0 && locales[0]?.languageCode) {
      deviceLanguage = locales[0].languageCode;
    } else if (typeof navigator !== 'undefined' && navigator.language) {
      // Web fallback: use browser language
      deviceLanguage = navigator.language.split('-')[0];
    }
  } catch (error) {
    // Fallback to browser language on web
    if (typeof navigator !== 'undefined' && navigator.language) {
      deviceLanguage = navigator.language.split('-')[0];
    }
  }

  // The phone reports Ukrainian as ISO 'uk'; the app's own code for it is 'ua'.
  const normalized = deviceLanguage === 'uk' ? 'ua' : deviceLanguage;
  return SUPPORTED_LANGUAGES.includes(normalized as any) ? normalized : null;
}

try {
  i18n
    .use(initReactI18next)
    .init({
      resources,
      lng: 'en',
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false, // React already escapes
      },
      react: {
        useSuspense: false,
      },
    });
} catch (error) {
  console.error('Error initializing i18n:', error);
  // Continue with default initialization
  i18n.use(initReactI18next).init({
    resources: { en: { translation: {} } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });
}

/**
 * The 'pt' strings are European Portuguese, but Intl's 'pt' rules are Brazilian,
 * where 0 takes the "one" form. Plurals for 'pt' are chosen by pt-PT rules.
 */
const plurals = i18n.services.pluralResolver;
const getRule = plurals.getRule.bind(plurals);
plurals.getRule = ((code: string, options?: object) =>
  getRule(code === 'pt' ? 'pt-PT' : code, options)) as typeof plurals.getRule;

/**
 * i18next picks plural rules by language code and 'ua' is not one, so under it
 * Ukrainian counts take English's one/other forms. The app, the server and the
 * scans keep 'ua'; i18next itself is only ever given 'uk'.
 */
export function toI18nLanguage(code: string): string {
  return code === 'ua' ? 'uk' : code;
}

/** The app's own code for what i18next reports: 'uk' → 'ua' (content files, Loc objects, exercise names). */
export { appLanguage } from './appLanguage';

// Every language switch, the startup one included, passes through here.
const changeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = ((lng?: string, callback?: Parameters<typeof changeLanguage>[1]) =>
  changeLanguage(lng ? toI18nLanguage(lng) : lng, callback)) as typeof i18n.changeLanguage;

export default i18n;

