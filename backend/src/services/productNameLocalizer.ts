/**
 * Fridge and shopping-list names in the reader's language.
 *
 * A family member's rows keep the name they stored, in their language, and the
 * app's dictionary only knows ~660 products, so a brand, a qualifier or a
 * free-typed name reached the reader as written and a shared list read in two
 * languages at once (31 Oct). Per name, in order:
 *   1. the product dictionary (utils/productNameTranslation.ts)
 *   2. the ingredient catalog's names in 15 languages, whole alias only
 *   3. the shared cache of earlier answers, per language
 *   4. the model (`product_names`), for a paid plan with AI consent and budget
 *      left; every answer is cached for everyone, so a name is asked once
 * A name none of these resolves is left out of the answer, and the app keeps
 * showing it as stored. Only names reach the model: no ids, owners or amounts.
 */

import { createHash } from 'node:crypto';
import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import { PRODUCT_NAMES_MAX_ITEMS, type ProductNamesOutput } from '../ai/schemas/productNames.js';
import { matchCatalogName } from '../nutrition/catalog.js';
import { defaultCanUseModel } from '../nutrition/enrich.js';
import { kv as defaultKv, type KV } from '../nutrition/kv.js';
import { logger } from '../utils/logger.js';
import { isSupportedLanguage, SUPPORTED_LANGUAGES, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { translateProductName } from '../utils/productNameTranslation.js';

export const LOCALIZE_MAX_NAMES = 50;
export const LOCALIZE_FEATURE_KEY = 'products.names';
const CACHE_TTL_SEC = 180 * 86_400;

type AiCaller = <T>(task: 'product_names', payload: AiCallPayload) => Promise<AiCallResult<T>>;

export interface LocalizeDeps {
  ai?: AiCaller;
  kv?: KV;
  supabase?: any;
  canUseModel?: (userId: string) => Promise<boolean>;
  catalogMatch?: typeof matchCatalogName;
}

/** App code → dictionary language; Ukrainian arrives as `uk` from some clients. Unknown → null. */
export function localizeLanguage(code: string | null | undefined): SupportedLanguageCode | null {
  const raw = (code ?? '').trim().toLowerCase();
  const short = raw === 'uk' ? 'ua' : raw.split(/[-_]/)[0];
  return isSupportedLanguage(short) ? short : null;
}

function clean(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function cacheKey(language: string, name: string): string {
  return `pn:v1:${language}:${createHash('sha256').update(clean(name).toLowerCase()).digest('hex').slice(0, 32)}`;
}

export function buildPrompt(names: readonly string[], language: SupportedLanguageCode): { system: string; user: string } {
  const lang = SUPPORTED_LANGUAGES[language];
  return {
    system:
      'You translate grocery product names from a fridge app and a shopping list; return JSON matching the schema. ' +
      'Names may be in any language. One item per numbered name, same idx. ' +
      `name: the same product the way a shop in ${lang} labels it, written in ${lang} only. ` +
      'Keep brands, numbers, percentages and pack sizes as written; never add or drop a food. ' +
      `A name already in ${lang}: return it unchanged.`,
    user: names.map((name, idx) => `${idx}: ${name.slice(0, 80)}`).join('\n'),
  };
}

/** A model answer the app can show: one line, a sane length, not empty. */
function usable(answer: string | undefined): string | null {
  const v = clean(answer ?? '');
  return v && v.length <= 80 && !/[\n\r]/.test(answer ?? '') ? v : null;
}

/**
 * Each name the server could put in `language`, keyed by the name as sent. A
 * name already in that language maps to itself.
 */
export async function localizeProductNames(
  userId: string,
  input: readonly string[],
  languageCode: string | null | undefined,
  deps: LocalizeDeps = {},
): Promise<Record<string, string>> {
  const language = localizeLanguage(languageCode);
  if (!language) return {};
  const store = deps.kv ?? defaultKv();
  const catalogMatch = deps.catalogMatch ?? matchCatalogName;
  const out: Record<string, string> = {};
  const names = [...new Set(input.map(clean).filter((n) => n.length >= 2 && n.length <= 80))].slice(0, LOCALIZE_MAX_NAMES);

  const unknown: string[] = [];
  for (const name of names) {
    const known = translateProductName(name, language);
    if (known !== name) {
      out[name] = known;
      continue;
    }
    const food = await catalogMatch(name, { supabase: deps.supabase, language }).catch(() => null);
    if (food?.name) {
      out[name] = food.name;
      continue;
    }
    const cached = await store.get(cacheKey(language, name)).catch(() => null);
    if (cached) out[name] = cached;
    else unknown.push(name);
  }
  if (unknown.length === 0) return out;

  const canUseModel = deps.canUseModel ?? defaultCanUseModel;
  if (!(await canUseModel(userId))) return out;

  const call = deps.ai ?? (aiCall as AiCaller);
  for (let start = 0; start < unknown.length; start += PRODUCT_NAMES_MAX_ITEMS) {
    const batch = unknown.slice(start, start + PRODUCT_NAMES_MAX_ITEMS);
    try {
      const result = await call<ProductNamesOutput>('product_names', {
        ...buildPrompt(batch, language),
        temperature: 0,
        attribution: { userId, featureKey: LOCALIZE_FEATURE_KEY },
      });
      for (const item of result.data?.items ?? []) {
        const name = batch[item.idx];
        const answer = name ? usable(item.name) : null;
        if (!name || !answer) continue;
        out[name] = answer;
        await store.set(cacheKey(language, name), answer, { ttlSec: CACHE_TTL_SEC }).catch(() => undefined);
      }
    } catch (err) {
      logger.warn({ task: 'product_names', code: (err as { code?: string })?.code }, 'product name translation failed');
    }
  }
  return out;
}
