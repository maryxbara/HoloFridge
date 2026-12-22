/**
 * Opening an Academy node from the path or Home. Locked nodes open nothing;
 * a done video can be replayed from the path (spec 4.1). A task day opens
 * its brief first (Fill, the list, the rescue, and the three task quizzes);
 * Meet Holo opens the fridge and is done.
 */

import type { AcademyPathNode } from './content/schema';
import type { NodeStatus } from './pathView';
import { GENERATED_TEMPLATES } from './path';
import { briefFor } from './guide';
import { localDate } from './lesson';
import { useAcademyStore } from './useAcademyStore';
import { openInventory } from '@/widgets/links';
import { trackAcademy } from './analytics';

type Nav = { navigate: (name: any, params?: any) => void; popTo?: (name: any, params?: any) => void };

export function openNode(navigation: Nav, node: AcademyPathNode, status: NodeStatus): boolean {
  if (status === 'locked') return false;
  const generated = (node.templates ?? []).some((t) => GENERATED_TEMPLATES.includes(t));
  if (status === 'done' && node.kind !== 'video') return false;
  if (status !== 'done') trackAcademy('academy_node_started', { node_id: node.id, kind: node.kind, day: node.day });
  if (briefFor(node.id)) {
    navigation.navigate('AcademyTask', { nodeId: node.id });
    return true;
  }
  if ((node.kind === 'lesson' || node.kind === 'test') && generated) {
    navigation.navigate('AcademyLesson', { nodeId: node.id });
    return true;
  }
  if (node.kind === 'video' && node.video) {
    navigation.navigate('AcademyVideo', { nodeId: node.id });
    return true;
  }
  if (node.task === 'meet') {
    openInventory(navigation as any);
    void useAcademyStore.getState().complete(node, localDate());
    return true;
  }
  if (node.kind === 'cook' && (node.recipe || node.task === 'rescue')) {
    navigation.navigate('AcademyCook', { nodeId: node.id });
    return true;
  }
  return false;
}
