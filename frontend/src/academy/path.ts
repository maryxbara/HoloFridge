/**
 * The 21-day path as the app reads it (content/path.json), plus the dated
 * Premium practice ids the server accepts (`practice.YYYY-MM-DD.1..3`).
 */

import pathJson from './content/path.json';
import type { AcademyPath, AcademyPathNode, AcademyPathUnit } from './content/schema';

export const PATH = pathJson as unknown as AcademyPath;
export const PATH_NODES: readonly AcademyPathNode[] = PATH.units.flatMap((u) => u.nodes);
export const GENERATED_TEMPLATES = ['L1', 'L2', 'L3', 'L7'];

const PRACTICE_RE = /^practice\.(\d{4}-\d{2}-\d{2})\.([1-3])$/;

export function practiceNode(id: string): AcademyPathNode | null {
  if (!PRACTICE_RE.test(id)) return null;
  return { id, day: 0, kind: 'practice', track: 'kitchen', level: 'medium', minutes: 2, titleKey: 'academy.node.practice', templates: ['L1', 'L2', 'L3'], questions: 5 };
}

export function nodeById(id: string): AcademyPathNode | null {
  return PATH_NODES.find((n) => n.id === id) ?? practiceNode(id);
}

export function unitOfDay(day: number): AcademyPathUnit | undefined {
  return PATH.units.find((u) => day >= u.days[0] && day <= u.days[1]);
}

export function nodesOfDay(day: number): AcademyPathNode[] {
  return PATH_NODES.filter((n) => n.day === day);
}

/** Nodes with generated questions on a path day. */
export function lessonNodes(day: number): string[] {
  return nodesOfDay(day)
    .filter((n) => (n.templates ?? []).some((t) => GENERATED_TEMPLATES.includes(t)))
    .map((n) => n.id);
}
