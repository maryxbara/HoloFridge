/**
 * The lesson-complete title (screen 13) for the node just finished: a cook
 * names its dish ("The perfect egg, rescued." / "Omelette, cooked."), a lesson
 * or test has its own line. The generic titles are only the fallback.
 *
 * The dish of a handwritten mission comes from missions.json through the node
 * (academy.mission.<id>.dish); a library recipe's title is passed in.
 */

import type { AcademyPathNode } from './content/schema';

export const nodeDoneKey = (nodeId: string) => `academy.done.node.${nodeId.replace(/\./g, '_')}`;

export function missionDishKey(node: AcademyPathNode | null): string | null {
  const recipe = node?.recipe as { kind?: string; id?: string } | undefined;
  return recipe?.kind === 'handwritten' && recipe.id ? `academy.mission.${recipe.id}.dish` : null;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

export function doneTitle(input: { node: AcademyPathNode | null; rescued: number; dish?: string | null }, t: T, exists: (key: string) => boolean): string {
  const { node, rescued } = input;
  const kind = node?.kind === 'cook' ? 'cook' : node?.kind === 'test' ? 'test' : 'lesson';
  if (kind === 'cook') {
    const key = missionDishKey(node);
    const dish = input.dish?.trim() || (key && exists(key) ? t(key) : null);
    if (dish) return t(rescued > 0 ? 'academy.done.dish_rescued' : 'academy.done.dish_cooked', { dish });
  }
  if (node && exists(nodeDoneKey(node.id))) return t(nodeDoneKey(node.id));
  if (kind === 'cook') return rescued > 0 ? t('academy.done.title_rescued', { count: rescued }) : t('academy.done.title_cook');
  return t(`academy.done.title_${kind}`);
}
