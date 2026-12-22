/**
 * The app's own two-letter language code from whatever i18next reports.
 * i18next runs Ukrainian as ISO 'uk' (for plural rules); app content, files
 * and the API key it 'ua'. Side-effect free, so it can be imported anywhere,
 * tests included, without starting i18n.
 */
export function appLanguage(i18nLanguage: string | null | undefined): string {
  const c = (i18nLanguage ?? 'en').toLowerCase().slice(0, 2);
  return c === 'uk' ? 'ua' : c;
}
