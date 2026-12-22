/**
 * 26 Nov 2026 (Mariia): British, American and Australian English.
 *
 * The app, the server and every content file keep the one language code 'en';
 * the variant only changes spelling and kitchen words on screen ("favourite" /
 * "favorite", "courgette" / "zucchini"), merged over en.json. It is detected
 * once from the phone's region and can be picked in the language list. The
 * chosen variant is also what marketing reads to tell the UK, US and AU apart.
 */
import * as Localization from 'expo-localization';
import en from './locales/en.json';
import enGB from './variants/en-GB.json';
import enUS from './variants/en-US.json';
import enAU from './variants/en-AU.json';

export type EnglishVariant = 'GB' | 'US' | 'AU';
export const ENGLISH_VARIANTS: EnglishVariant[] = ['GB', 'US', 'AU'];

const OVERRIDES: Record<EnglishVariant, object> = { GB: enGB, US: enUS, AU: enAU };

/** The pickable codes the language lists show for English. */
export const ENGLISH_PICKS = ['en-GB', 'en-US', 'en-AU'] as const;

export const ENGLISH_NAMES: Record<EnglishVariant, { native: string; en: string }> = {
  GB: { native: 'English (UK)', en: 'British English' },
  US: { native: 'English (US)', en: 'American English' },
  AU: { native: 'English (Australia)', en: 'Australian English' },
};

/** 'en-US' → 'US'; anything else → null. */
export function variantOfPick(code: string): EnglishVariant | null {
  const m = /^en[-_](GB|US|AU)$/i.exec(code);
  return m ? (m[1].toUpperCase() as EnglishVariant) : null;
}

/** The phone's region: US → US, Australia and New Zealand → AU, everywhere else → GB. */
export function detectEnglishVariant(): EnglishVariant {
  try {
    const region = (Localization.getLocales()?.[0]?.regionCode || '').toUpperCase();
    if (region === 'US' || region === 'PR') return 'US';
    if (region === 'AU' || region === 'NZ') return 'AU';
  } catch {
    /* no locale: British spelling, the app's European default */
  }
  return 'GB';
}

function deepMerge(base: any, over: any): any {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over ?? base;
  const out: any = Array.isArray(base) ? [...base] : { ...(base ?? {}) };
  for (const [k, v] of Object.entries(over)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(base?.[k], v) : v;
  return out;
}

/** en.json with the variant's words, the bundle i18next serves for 'en'. */
export function englishBundle(variant: EnglishVariant): object {
  return deepMerge(en, OVERRIDES[variant]);
}

let current: EnglishVariant | null = null;

/** Puts the variant's strings under 'en'. Cheap to call again with the same one. */
export function applyEnglishVariant(i18n: { addResourceBundle: (...a: any[]) => unknown }, variant: EnglishVariant): void {
  if (current === variant) return;
  i18n.addResourceBundle('en', 'translation', englishBundle(variant), false, true);
  current = variant;
}

/** Tests only. */
export function _resetEnglishVariant(): void {
  current = null;
}

/** A language list with English shown as its three variants, in place. */
export function withEnglishVariants(codes: readonly string[]): string[] {
  return codes.flatMap((c) => (c === 'en' ? [...ENGLISH_PICKS] : [c]));
}

/** The list entry that is selected now: 'en' shows as its variant. */
export function pickCodeOf(language: string, variant: EnglishVariant | null): string {
  return language === 'en' ? `en-${variant ?? 'GB'}` : language;
}

/** A name for any list entry: the variant's own name for English, else the given table. */
export function pickName(code: string, names: Record<string, string>, which: 'native' | 'en' = 'native'): string | undefined {
  const v = variantOfPick(code);
  return v ? ENGLISH_NAMES[v][which] : names[code];
}
