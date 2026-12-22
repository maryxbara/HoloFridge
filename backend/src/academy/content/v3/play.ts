/**
 * A V3 question as the app plays it, and its grading. Order items and the
 * right side of a match go out shuffled, each with its index in the file:
 *
 * - choice, watch: choice is the option index ("1");
 * - truefalse: "true" or "false";
 * - order: the item ids in the user's order, right when they read 0, 1, 2…;
 * - match: per left side, the id of the right side put next to it, right when
 *   every one has that left side's right text (a right side may repeat).
 *
 * In a lesson the answer, why and source go with the question, so the phone
 * marks it at once. In the level exam they do not: the server grades each
 * answer and sends them back with the result.
 */

import { pick } from './load.js';
import type { Loc, V3Question, V3Source } from './schema.js';
import { optionIcons, type OptionIcon } from './optionIcons.js';

export type Choice = string | string[];

export type PlayQuestion = {
  key: string;
  q: string;
  why?: string;
  source?: V3Source;
} & (
  | { type: 'choice'; options: string[]; icons?: (OptionIcon | null)[]; answer?: number }
  | { type: 'watch'; video: string; options: string[]; icons?: (OptionIcon | null)[]; answer?: number }
  | { type: 'truefalse'; answer?: boolean }
  | { type: 'order'; items: { id: number; text: string }[] }
  | { type: 'match'; left: string[]; right: { id: number; text: string }[]; answer?: string[] }
);

/** A line icon per option, read from the English copy (optionIcons.ts); omitted when none matches. */
const iconsOf = (options: Loc[]) => {
  const icons = optionIcons(options.map((o) => o.en));
  return icons ? { icons } : {};
};

/** A repeatable shuffle: the same seed gives the same order all day. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let x = h;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(list: readonly T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A shuffle that never leaves the list in its right order (a list of one aside). */
function mixed<T>(list: readonly T[], rand: () => number): T[] {
  if (list.length < 2) return [...list];
  for (let i = 0; i < 6; i += 1) {
    const out = shuffle(list, rand);
    if (out.some((x, k) => x !== list[k])) return out;
  }
  return [...list.slice(1), list[0]];
}

export function playQuestion(q: V3Question, key: string, lang: string, sources: Record<string, V3Source>, opts: { answers: boolean; seed: string }): PlayQuestion {
  const L = (v: Loc) => pick(v, lang);
  const rand = seeded(`${opts.seed}:${key}`);
  const extra = opts.answers ? { why: L(q.why), source: sourceLine(sources[q.source]) } : {};
  const base = { key, q: L(q.q), ...extra };
  switch (q.type) {
    case 'choice':
      return { ...base, type: 'choice', options: q.options.map(L), ...iconsOf(q.options), ...(opts.answers ? { answer: q.answer } : {}) };
    case 'watch':
      return { ...base, type: 'watch', video: q.video, options: q.options.map(L), ...iconsOf(q.options), ...(opts.answers ? { answer: q.answer } : {}) };
    case 'truefalse':
      return { ...base, type: 'truefalse', ...(opts.answers ? { answer: q.answer } : {}) };
    case 'order':
      return { ...base, type: 'order', items: mixed(q.items.map((it, id) => ({ id, text: L(it) })), rand) };
    case 'match':
      return {
        ...base,
        type: 'match',
        left: q.pairs.map((p) => L(p[0])),
        right: mixed(q.pairs.map((p, id) => ({ id, text: L(p[1]) })), rand),
        ...(opts.answers ? { answer: q.pairs.map((p) => L(p[1])) } : {}),
      };
  }
}

/** "Source: " shows the title up to " — " (LESSONS_SPEC.md). */
export const sourceLine = (s: V3Source | undefined): V3Source | undefined => (s ? { title: s.title.split(' — ')[0].trim(), url: s.url } : undefined);

export function grade(q: V3Question, choice: Choice): boolean {
  const list = Array.isArray(choice) ? choice : [choice];
  switch (q.type) {
    case 'choice':
    case 'watch':
      return typeof choice === 'string' && Number(choice) === q.answer;
    case 'truefalse':
      return choice === String(q.answer);
    case 'order':
      return list.length === q.items.length && list.every((id, i) => Number(id) === i);
    case 'match':
      return list.length === q.pairs.length && list.every((id, i) => q.pairs[Number(id)]?.[1].en === q.pairs[i][1].en);
  }
}

/** The right answer in the form the app marks it with. */
export function answerOf(q: V3Question, lang: string): Choice {
  switch (q.type) {
    case 'choice':
    case 'watch':
      return String(q.answer);
    case 'truefalse':
      return String(q.answer);
    case 'order':
      return q.items.map((_, i) => String(i));
    case 'match':
      return q.pairs.map((p) => pick(p[1], lang));
  }
}
