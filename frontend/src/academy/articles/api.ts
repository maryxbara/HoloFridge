/**
 * Holo Academy knowledge layer (handoff: "Holo Academy — Content Architecture",
 * 23 Nov 2026): the 24 sections and their published cards, read straight from
 * Supabase (RLS shows published cards only). A section's title and a card's
 * copy are Loc objects in the 15 app languages; `pick` falls back to English.
 */

import { supabase } from '@/services/supabase';
import { appLanguage } from '@/i18n/appLanguage';
import { apiClient } from '@/services/api';
import { token, wrap, type AcademyResult } from '../api';

export type Loc = Record<string, string | undefined> & { en: string };

export interface ArticleSection {
  key: string;
  block: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
  phase: 1 | 2 | 3;
  order: number;
  title: Loc;
  review: string | null;
}

export interface ArticleAction {
  kind: 'recipes' | 'filter' | 'list' | 'route';
  route?: string | null;
  filter?: string | null;
  label: Loc;
}

export interface Article {
  id: string;
  section_key: string;
  slug: string;
  order: number;
  title: Loc;
  body: { lead: Loc; point: Loc[]; apply: Loc[]; important: Loc | null };
  action: ArticleAction;
  sources: { title: string; url: string | null }[];
  cover_url: string | null;
  hide_when_kcal_off: boolean;
  /** The card's game (24 Nov 2026); null until the games migration has run. */
  game?: KnowledgeGame | null;
}

export type GameQuestion =
  | { type: 'pick'; q: Loc; options: Loc[]; answer: number; why: Loc }
  | { type: 'tf'; q: Loc; answer: boolean; why: Loc }
  | { type: 'split'; q?: Loc; bins: [Loc, Loc]; items: { label: Loc; bin: 0 | 1 }[] };

export interface KnowledgeGame {
  xp: { base: number; perCorrect: number };
  questions: GameQuestion[];
}

export function pick(loc: Loc | null | undefined, lang: string | null | undefined): string {
  if (!loc) return '';
  const l = appLanguage(lang);
  return loc[l] || loc.en;
}

export const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

/** Sections in block order, then the doc's order. */
export async function fetchSections(): Promise<ArticleSection[]> {
  const { data, error } = await supabase.from('academy_sections').select('key, block, phase, "order", title, review').order('block').order('order');
  if (error || !data) return [];
  return data as ArticleSection[];
}

/** Published cards of one section, in order; empty for a section not yet written. */
export async function fetchArticles(sectionKey: string): Promise<Article[]> {
  const cols = 'id, section_key, slug, "order", title, body, action, sources, cover_url, hide_when_kcal_off';
  const run = (c: string) => supabase.from('academy_articles').select(c).eq('section_key', sectionKey).eq('status', 'published').order('order');
  // `game` arrives with its own migration; before it runs, the cards still load without it.
  let { data, error } = await run(`${cols}, game`);
  if (error) ({ data, error } = await run(cols));
  if (error || !data) return [];
  return data as unknown as Article[];
}

/** How many published cards each section has, for the sections page. */
export async function fetchArticleCounts(): Promise<Record<string, number>> {
  const slugs = await fetchSectionSlugs();
  return Object.fromEntries(Object.entries(slugs).map(([k, v]) => [k, v.length]));
}

/** The published cards' slugs, per section (for counts and finished games). */
export async function fetchSectionSlugs(): Promise<Record<string, string[]>> {
  const { data, error } = await supabase.from('academy_articles').select('section_key, slug').eq('status', 'published');
  if (error || !data) return {};
  const out: Record<string, string[]> = {};
  for (const r of data as { section_key: string; slug: string }[]) (out[r.section_key] ??= []).push(r.slug);
  return out;
}

/** XP a card's game pays: the base plus a bonus per first-try right answer (mirrors the server). */
export function gameXp(game: KnowledgeGame, correct: number): number {
  return Math.min(16, game.xp.base + game.xp.perCorrect * Math.max(0, Math.min(correct, game.questions.length)));
}

/** The cards whose game this account has finished. */
export async function fetchKnowledgeDone(): Promise<AcademyResult<{ slugs: string[]; finals?: string[] }>> {
  return wrap(await apiClient.get('/api/academy/knowledge/done', token(), false));
}

/** Pays a finished card's XP once; the key is chosen by the screen and kept for retries. */
export async function postKnowledgeComplete(body: { slug: string; correct: number; date: string }, key: string): Promise<AcademyResult<{ slug: string; xp: number; already: boolean }>> {
  return wrap(await apiClient.post('/api/academy/knowledge/complete', body, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

/** A course's final test: ten questions across its cards; eight right pays its XP once. */
export const FINAL_TEST = { questions: 10, pass: 8, xp: 50 } as const;

/** Builds the final test: one question per card in turn, until ten (or the course runs out). */
export function finalQuestions<T extends { game?: KnowledgeGame | null }>(cards: readonly T[], size: number = FINAL_TEST.questions): { card: T; index: number }[] {
  const withGame = cards.filter((c) => (c.game?.questions?.length ?? 0) > 0);
  const out: { card: T; index: number }[] = [];
  for (let round = 0; out.length < size; round++) {
    let added = false;
    for (const c of withGame) {
      if (out.length >= size) break;
      if (round < c.game!.questions.length) {
        out.push({ card: c, index: round });
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

export async function postKnowledgeFinal(
  body: { section: string; correct: number; total: number; date: string },
  key: string,
): Promise<AcademyResult<{ section: string; passed: boolean; xp: number; already: boolean; correct: number; total: number }>> {
  return wrap(await apiClient.post('/api/academy/knowledge/final', body, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}
