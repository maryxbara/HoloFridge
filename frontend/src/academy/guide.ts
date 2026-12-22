/**
 * Guided tasks (Academy 1.3, board T1–T4): the brief before a task day and,
 * for the three tasks the server can check (fill, list, rescue), Holo on the
 * real screen. Each guide names the pages it shows on, the tour anchor it
 * spotlights and the goal; progress is read from the stores and the rescue
 * records, never from a timer. Pure; no React, no i18n.
 *
 * Plan 3 meals, the fridge audit and the no-buy day stay lessons: they get
 * the brief before the quiz and no guide, because nothing on the server
 * checks them on the real screen yet.
 */

import { FILL_TARGET } from '@/firstweek/quest';
import type { AcademyPathNode } from './content/schema';

export type GuideTask = 'fill' | 'list' | 'rescue';

export interface GuideSpec {
  task: GuideTask;
  /** Route names where the coach shows; anywhere else it waits. */
  routes: readonly string[];
  /** The `TourAnchor` the coach measures and rings. */
  anchor: string;
  /** What the server counts as done (FILL_TARGET products, one list item, one rescue). */
  total: number;
}

export const GUIDES: Readonly<Record<GuideTask, GuideSpec>> = {
  fill: { task: 'fill', routes: ['Inventory'], anchor: 'inventory.quickAdd', total: FILL_TARGET },
  list: { task: 'list', routes: ['ShoppingList', 'ShoppingListOverview'], anchor: 'shopping.addButton', total: 1 },
  rescue: { task: 'rescue', routes: ['RescueMission'], anchor: 'rescue.card', total: 1 },
};

export interface Brief {
  /** The guide that follows "Show me"; null opens the lesson. */
  guide: GuideTask | null;
  /** i18n plural key for the goal pill ("5 products", "4 questions"). */
  goalKey: string;
}

/** The six task days of the path, by node id. */
export const BRIEFS: Readonly<Record<string, Brief>> = {
  'u1.d1.fill': { guide: 'fill', goalKey: 'academy.task.goal_products' },
  'u1.d4.list': { guide: 'list', goalKey: 'academy.task.goal_items' },
  'u1.d5.rescue': { guide: 'rescue', goalKey: 'academy.task.goal_rescue' },
  'u2.d13.plan': { guide: null, goalKey: 'academy.task.goal_questions' },
  'u3.d15.audit': { guide: null, goalKey: 'academy.task.goal_questions' },
  'u3.d19.nobuy': { guide: null, goalKey: 'academy.task.goal_questions' },
};

export const briefFor = (nodeId: string): Brief | null => BRIEFS[nodeId] ?? null;

/** i18n key prefix of a brief's copy: academy.task.<u1_d1_fill>.why / .step1–3. */
export const briefKey = (nodeId: string) => `academy.task.${nodeId.replace(/\./g, '_')}`;

/** The goal on the brief's pill: the guide's target, else the lesson's questions. */
export function briefGoal(node: Pick<AcademyPathNode, 'id' | 'questions'>): number {
  const brief = briefFor(node.id);
  return brief?.guide ? GUIDES[brief.guide].total : node.questions ?? 0;
}

/**
 * What the server pays for finishing this brief's node (backend progress.ts):
 * a guided task completes with `auto`, so a lesson-kind node pays its base 10
 * and a cook pays 25 with no rescue keys; a quiz pays 10 plus 2 per first-try
 * right answer, up to 20.
 */
export function briefXp(node: Pick<AcademyPathNode, 'id' | 'kind' | 'questions'>): { min: number; max: number } {
  if (node.kind === 'cook') return { min: 25, max: 25 };
  if (briefFor(node.id)?.guide) return { min: 10, max: 10 };
  return { min: 10, max: Math.min(20, 10 + 2 * (node.questions ?? 0)) };
}

export interface GuideSignals {
  products: number;
  listItems: number;
  /** Rescues recorded since the guide started. */
  rescued: number;
}

/** Steps done toward the goal, capped at it. */
export function guideProgress(task: GuideTask, s: GuideSignals): number {
  const n = task === 'fill' ? s.products : task === 'list' ? s.listItems : s.rescued;
  return Math.max(0, Math.min(GUIDES[task].total, n));
}

/** The name of something in `now` that `before` did not have (by id). */
export function newest<T extends { id: string; name: string }>(before: ReadonlySet<string>, now: readonly T[]): string | null {
  return now.find((x) => !before.has(x.id))?.name ?? null;
}
