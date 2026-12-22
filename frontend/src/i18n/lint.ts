/**
 * i18n lint (S13). Pure functions shared by `scripts/i18n-lint.ts` and the jest
 * test, so "no missing-key warnings; lint passes" is checked the same way in
 * both places.
 *
 * Rules (plan B5.14, holo-upgrade.mdc):
 * - EN is the source of keys. UA must have every key (plural forms included).
 * - The 13 other locales fall back to EN; every key they lack must be listed in
 *   their `_needs_translation.keys` so the gap is a decision, not an accident.
 * - Holo voice on upgrade copy: no "!", one sentence per string, no medical
 *   words. Legacy copy is reported, never edited here (R-answers).
 * - Plurals: EN `_one` needs `_other`; UA `_one` needs `_few`, `_many`, `_other`;
 *   a placeholder present in `_one` must be present in every form (CLDR "one"
 *   covers 21, 31, 41…, so `{{count}}` is never dropped from `_one`).
 */

export type Flat = Record<string, string>;

export const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'] as const;

export const UA_FORMS = ['_one', '_few', '_many', '_other'] as const;

export const MEDICAL_WORDS = [
  /\bdiagnos(e|is|ed|ing)\b/i,
  /\btreat(s|ed|ing|ment)?\b/i,
  /\bcur(e|es|ed|ing)\b/i,
  /\bdeficien(cy|cies|t)\b/i,
  /діагноз/i,
  /лікув/i,
  /вилік/i,
  /дефіцит/i,
];

export function flatten(obj: Record<string, unknown>, prefix = '', out: Flat = {}): Flat {
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_needs_translation') continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out);
    else if (typeof v === 'string') out[key] = v;
  }
  return out;
}

/** `kcal.left_one` → `kcal.left`; other keys unchanged. */
export function baseKey(key: string): string {
  for (const s of PLURAL_SUFFIXES) if (key.endsWith(s)) return key.slice(0, -s.length);
  return key;
}

export function missingKeys(source: Flat, target: Flat): string[] {
  return Object.keys(source).filter((k) => !(k in target));
}

export interface NeedsTranslation {
  fallback: string;
  keys: string[];
}

/** Missing keys that are not covered by the locale's `_needs_translation` list. */
export function unflaggedMissing(source: Flat, target: Flat, flag: NeedsTranslation | undefined): string[] {
  const flagged = new Set((flag?.keys ?? []).map(baseKey));
  return missingKeys(source, target).filter((k) => !flagged.has(baseKey(k)));
}

export interface CopyIssue {
  key: string;
  rule: 'exclamation' | 'sentences' | 'medical';
  value: string;
}

export function sentenceCount(s: string): number {
  // A terminator followed by whitespace and another character starts a new sentence.
  const breaks = s.match(/[.!?…](\s+)(?=\S)/g)?.length ?? 0;
  return breaks + 1;
}

/** Copy the plan prescribes verbatim with two sentences (B5.14 / B5.15). */
export const TWO_SENTENCE_ALLOWED = new Set([
  // Holo feels real, Phase 1 fallback lines, task copy verbatim: "Yesterday you rescued {{item}}. Thank you."
  'guide.fallback.yesterday_rescue',
  'guide.fallback.yesterday_rescue_more',
  'guide.fallback.yesterday_cooked',
  'guide.fallback.yesterday_home',
  'guide.fallback.morning',
  'guide.fallback.evening',
  // Phase 2 A, the header Holo's line, task copy verbatim: "{{item}} is already at home. No need to buy another."
  'guide.tap.at_home',
  'pw.fridge.empty',
  'widgets.fridge.empty',
  // Ranks / XP proposal §6, streak reset copy verbatim: "New week, new count. Your recipes stay."
  'streak.sheet.reset',
  // Rescue mission done state, reference copy: "All three rescued. Holo is glowing."
  'rescue.done.all',
  'rescue.done.partial',
  // First week page subtitle, reference copy: "One small step a day. Holo shows the way."
  'firstweek.subtitle',
  // Evening check-in replies, task copy verbatim: "Noted. Tomorrow is a fresh page."
  'checkin.reply.cooked',
  'checkin.reply.ate_out',
  'checkin.reply.ate_out_none',
  'checkin.reply.skipped',
  // Holo's rhythm, mockup 5 copy verbatim: "Home cards and Sunday recap. No notifications."
  'profile.rhythm.options.quiet.body',
  // Living Holo mood lines, mockup 6 copy verbatim: "Your fridge is calm. Holo is glowing."
  'home.mood.glowing',
  'home.mood.checkin',
  'home.mood.soon.single',
  'home.mood.soon.pair',
  'home.mood.soon.count',
  'home.mood.today.single',
  'home.mood.today.more',
  'home.mood.sleepy',
  // The same line counted, for the phone widget with Show details off (mockup 7).
  'pw.mood.today_count',
  // Today with Holo status lines, task copy verbatim: "All three done. Holo is glowing."
  'home.rituals.status.none',
  'home.rituals.status.started',
  'home.rituals.status.all',
  'home.rituals.status.all_watch',
  // Holo's jar, task copy verbatim: "Goal reached. Holo kept {{amount}} this month."
  'jar.goal_reached',
  'jar.footnote',
  // Sunday recap Holo lines, task copy verbatim: "A calm week. Nothing went to waste."
  'home.recap.line.calm',
  'home.recap.line.more_kept',
  'home.recap.line.busy_item',
  'home.recap.line.busy',
  'home.recap.line.quiet',
  // Holo Academy spec §§4.3, 4.4, 10.1, 11, 16, prescribed verbatim.
  'academy.welcome_back',
  'academy.gift.title',
  'academy.gift.premium',
  'academy.gift.ends_tomorrow',
  'academy.video.d7.title',
  'academy.video.d11.line',
  'academy.video.d21.title',
  'academy.video.d21.line',
  // Holo's egg line, Mariia's copy verbatim (USDA FSIS: white and yolk firm).
  'academy.holo.cook_egg',
  // Academy v2, the EN + UA list Mariia approved verbatim.
  'academy.exam.rule_sub',
  'academy.exam.holo_intro',
  'academy.exam.title_passed',
  'academy.exam.title_failed',
  'academy.exam.sub_failed',
  'academy.exam.holo_failed',
  'academy.cert.number',
  'academy.cert.holo',
  'academy.cert.title.fridge_foundations',
  'academy.task.photo.why',
  'academy.task.spot.why',
  'academy.task.spot.miss',
  'academy.task.spot.holo_right',
  'academy.task.match.wrong',
  'academy.task.build.holo',
  'academy.task.mission.title',
  'academy.task.mission.holo',
  'academy.task.mission.no_camera',
  'academy.task.mission.holo_right',
  // The agency's own name has periods: "U.S. Fire Administration".
  'academy.source.usfa',
  // Board 4 widget A copy verbatim: "10 questions. 8 to pass."
  'academy.widget.cert.exam_rule',
  // The bridge guide's copy verbatim (Mariia, 14 Nov): "Done. Back to the lesson."
  'academy.v3.bridge.guide_done',
  // The bridge, done, verbatim (Mariia, 15 Nov): "Done. Well handled."
  'academy.v3.bridge.done_line',
]);

/** FoodKeeper storage notes keep the published wording, which can be several sentences. */
export function allowsManySentences(key: string): boolean {
  const b = baseKey(key);
  // Certificate names are titles in the approved "Холодильник. Основи" form (Subject. Level), not two sentences (16 Nov).
  // Advent story chapters are narrative (25 Nov, Mariia: "connected with the Christmas story").
  return TWO_SENTENCE_ALLOWED.has(b) || b.startsWith('academy.note.') || b.startsWith('academy.cert.title.') || /^advent\.door_\d+_story$/.test(b);
}

export function lintCopy(flat: Flat, keys: Iterable<string>): CopyIssue[] {
  const issues: CopyIssue[] = [];
  for (const key of keys) {
    const value = flat[key];
    if (typeof value !== 'string') continue;
    if (value.includes('!')) issues.push({ key, rule: 'exclamation', value });
    if (sentenceCount(value) > 1 && !allowsManySentences(key)) issues.push({ key, rule: 'sentences', value });
    if (MEDICAL_WORDS.some((re) => re.test(value))) issues.push({ key, rule: 'medical', value });
  }
  return issues;
}

export interface PluralIssue {
  key: string;
  problem: string;
}

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

function placeholders(s: string): Set<string> {
  return new Set([...s.matchAll(PLACEHOLDER)].map((m) => m[1]));
}

export function lintPlurals(flat: Flat, forms: readonly string[]): PluralIssue[] {
  const issues: PluralIssue[] = [];
  const bases = new Set(Object.keys(flat).filter((k) => k.endsWith('_one')).map(baseKey));
  for (const base of bases) {
    const present = forms.filter((f) => `${base}${f}` in flat);
    // i18next falls back from `_other` to the bare key, so a bare key stands in for it.
    const missing = forms.filter((f) => !(`${base}${f}` in flat) && !(f === '_other' && base in flat));
    if (missing.length) issues.push({ key: base, problem: `missing forms ${missing.join(', ')}` });
    const one = placeholders(flat[`${base}_one`]);
    for (const f of present) {
      const have = placeholders(flat[`${base}${f}`]);
      for (const p of one) if (!have.has(p)) issues.push({ key: `${base}${f}`, problem: `drops {{${p}}} present in _one` });
    }
  }
  return issues;
}
