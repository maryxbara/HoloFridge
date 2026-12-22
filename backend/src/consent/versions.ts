/**
 * Consent versions and the processor list (Holo upgrade S8, A11, B5.12,
 * R-answers Q11).
 *
 * A consent is an answer to a specific text. When the text changes in a way that
 * matters (a processor added, a purpose widened) the version below is bumped and
 * the app asks again; a stored answer for an older version still counts as
 * consent for the features that existed then, so nothing breaks the day of the
 * update — the app simply shows the new text on the next relevant tap.
 *
 * Processors are returned as keys; the app renders the names and roles through
 * i18n so the list reads correctly in every language. Only processors that touch
 * user data at ship time are listed (Q11): OpenAI (model, speech and images, on
 * the Global project), Google Cloud Vision (OCR), FatSecret and Open Food Facts
 * (food lookups by name or barcode, no account data). USDA receives no personal
 * data and is listed for transparency only. Gemini consumer API and Groq were
 * removed in S2; the Vertex text fallback (`google_cloud_eu`) on 12 Oct 2026.
 * Dropping a processor narrows the consent text, so the version is not bumped.
 * 2026-11: the consent text names USDA FoodData Central and says what each food
 * database receives (Open Food Facts barcodes, FatSecret names or barcodes).
 *
 * The `_eu` key is the contract with the app and keeps its name; `region` is
 * what the user is told, and must change with the project actually used.
 */

export const AI_CONSENT_VERSION = '2026-11';
export const HEALTH_CONSENT_VERSION = '2026-10';

export type ProcessorRole = 'model' | 'ocr' | 'food_data' | 'reference_only';

export interface Processor {
  key: 'openai_eu' | 'google_vision' | 'fatsecret' | 'open_food_facts' | 'usda';
  role: ProcessorRole;
  /** Where the processing happens, as told to the user. */
  region: 'EU' | 'US' | 'global';
  /** False when no personal data is sent (listed for transparency only). */
  personalData: boolean;
}

export const AI_PROCESSORS: readonly Processor[] = [
  { key: 'openai_eu', role: 'model', region: 'US', personalData: true },
  { key: 'google_vision', role: 'ocr', region: 'global', personalData: true },
  { key: 'fatsecret', role: 'food_data', region: 'global', personalData: false },
  { key: 'open_food_facts', role: 'food_data', region: 'EU', personalData: false },
  { key: 'usda', role: 'reference_only', region: 'US', personalData: false },
];

/** Accepts the current version or any earlier one we have shipped. */
export const KNOWN_AI_CONSENT_VERSIONS: readonly string[] = [AI_CONSENT_VERSION, '2026-10'];
export const KNOWN_HEALTH_CONSENT_VERSIONS: readonly string[] = [HEALTH_CONSENT_VERSION];
