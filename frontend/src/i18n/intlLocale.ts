/**
 * The locale for `Intl` / `toLocaleDateString` in the app language, not the
 * phone's: a Ukrainian app on an English phone was writing "We Th Fr" under
 * the Activity bars (13 Oct). The app's own code for Ukrainian is 'ua'; `Intl`
 * knows it as 'uk'. Pass `i18n.language` from `useTranslation()` so the label
 * follows a language switch.
 *
 * Kept free of imports on purpose: screens' tests mock `react-i18next`, and
 * pulling in `@/i18n` there would initialise i18next against the mock.
 */
export function intlLocale(language: string | null | undefined): string {
  const code = (language || 'en').trim();
  return code === 'ua' ? 'uk' : code;
}
