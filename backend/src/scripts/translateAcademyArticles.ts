/**
 * Fill the missing languages of Holo Academy knowledge cards (24 Nov 2026).
 *
 * The cards are written by hand in English + Ukrainian. This script drafts the
 * other 13 app languages for every card still in `draft`, then moves the card
 * to `review`. Nothing is published here — a person reads the cards and runs
 * the publish SQL (see the handoff README).
 *
 *   cd backend && npx tsx src/scripts/translateAcademyArticles.ts --sections=snacks,sauces_spices,hidden_calories
 *   (add --dry to print one card without writing)
 */
import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { env } from '../config/env.js';

const LANGS = ['ru', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'lt', 'nl', 'sv', 'da', 'fi', 'ro'] as const;
const NAMES: Record<string, string> = {
  ru: 'Russian', de: 'German', fr: 'French', es: 'Spanish (Spain)', it: 'Italian', pt: 'Portuguese (Portugal)',
  pl: 'Polish', lt: 'Lithuanian', nl: 'Dutch', sv: 'Swedish', da: 'Danish', fi: 'Finnish', ro: 'Romanian',
};
const MODEL = process.env.ACADEMY_TRANSLATE_MODEL || 'gpt-4o';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const sections = (arg('sections') || '').split(',').filter(Boolean);
const dry = process.argv.includes('--dry');
/** --all: also fill missing languages on cards already in review/published (status unchanged). */
const all = process.argv.includes('--all');
if (!sections.length) {
  console.error('Usage: --sections=snacks,sauces_spices');
  process.exit(1);
}
if (!env.OPENAI_API_KEY) throw new Error('Missing OPENAI_API_KEY');

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

type Loc = Record<string, string> & { en: string };
const isLoc = (o: unknown): o is Loc => !!o && typeof o === 'object' && !Array.isArray(o) && typeof (o as Loc).en === 'string';

/** Every {en, …} object inside a value, in document order. */
function locs(v: unknown, out: Loc[] = []): Loc[] {
  if (isLoc(v)) {
    out.push(v);
    return out;
  }
  if (Array.isArray(v)) v.forEach((x) => locs(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => locs(x, out));
  return out;
}

const SYSTEM = `You are the native copywriter for Holo Fridge, a premium, calm, minimal food & home app (Apple/Dior tone).
You receive short UI texts from a food-knowledge card, each in English (source) and Ukrainian (reference).
Write each one as a native copywriter in the target language would — by meaning, not word by word.
Rules: informal "you" (du/tu/ty/sinä…); short and elegant; keep every number, unit, °C, %, kcal and product name exact;
food-safety facts must not change; keep quiz answers unambiguous; no emojis; keep sentence punctuation style.
Return JSON: {"<lang>": ["text for item 0", "text for item 1", ...], ...} with exactly one string per item, same order.`;

async function translate(items: Loc[], langs: readonly string[]): Promise<Record<string, string[]>> {
  const user = JSON.stringify({
    target_languages: langs.map((l) => `${l} = ${NAMES[l]}`),
    items: items.map((x, i) => ({ i, en: x.en, ua: x.ua ?? '' })),
  });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await openai.chat.completions.create({
        model: MODEL,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: user },
        ],
      });
      const out = JSON.parse(r.choices[0]?.message?.content || '{}') as Record<string, string[]>;
      for (const l of langs) if (!Array.isArray(out[l]) || out[l].length !== items.length) throw new Error(`bad ${l}`);
      return out;
    } catch (e) {
      console.warn(`  retry ${attempt}: ${(e as Error).message}`);
    }
  }
  throw new Error('translation failed');
}

async function main() {
  const { data, error } = await supabase
    .from('academy_articles')
    .select('id, slug, title, body, action, game, status')
    .in('section_key', sections)
    .order('section_key')
    .order('order');
  if (error) throw error;
  const rows = (data ?? []).filter((a) => all || a.status === 'draft');
  console.log(`${rows.length} cards in ${sections.join(', ')}`);
  for (const a of rows) {
    const all = [...locs(a.title), ...locs(a.body), ...locs(a.action), ...locs(a.game)];
    const need = LANGS.filter((l) => all.some((x) => !x[l]?.trim()));
    if (need.length) {
      // two halves keep each answer well inside the output limit
      const halves = [need.slice(0, 7), need.slice(7)].filter((h) => h.length);
      for (const h of halves) {
        const out = await translate(all, h);
        all.forEach((x, i) => h.forEach((l) => (x[l] = out[l][i].trim())));
      }
    }
    if (dry) {
      console.log(JSON.stringify(a.title, null, 1));
      return;
    }
    if (!need.length) continue;
    const status = a.status === 'draft' ? 'review' : a.status;
    const { error: upErr } = await supabase
      .from('academy_articles')
      .update({ title: a.title, body: a.body, action: a.action, game: a.game, status, updated_at: new Date().toISOString() })
      .eq('id', a.id);
    if (upErr) throw upErr;
    console.log(`  ✓ ${a.slug} → ${status}`);
  }
  console.log('Done. Read the cards, then publish with the SQL in handoff/academy-knowledge/README.md');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
