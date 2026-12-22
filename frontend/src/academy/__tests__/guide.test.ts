/**
 * Academy 1.3 guide registry: six briefs, three real-screen guides whose
 * targets exist on the real pages, and goals and XP
 * as the server counts them.
 */

import fs from 'fs';
import path from 'path';
import { FILL_TARGET } from '@/firstweek/quest';
import { nodeById } from '../path';
import { BRIEFS, briefFor, briefGoal, briefXp, GUIDES, guideProgress, newest } from '../guide';

const SRC = path.join(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

describe('briefs', () => {
  it('cover the six task days, each a real path node', () => {
    expect(Object.keys(BRIEFS).sort()).toEqual(['u1.d1.fill', 'u1.d4.list', 'u1.d5.rescue', 'u2.d13.plan', 'u3.d15.audit', 'u3.d19.nobuy']);
    for (const id of Object.keys(BRIEFS)) expect(nodeById(id)).toBeDefined();
    expect(briefFor('u1.d2.sort')).toBeNull();
  });

  it('guide exactly the tasks the server checks, and leave 13, 15 and 19 as quizzes', () => {
    expect(briefFor('u1.d1.fill')?.guide).toBe('fill');
    expect(briefFor('u1.d4.list')?.guide).toBe('list');
    expect(briefFor('u1.d5.rescue')?.guide).toBe('rescue');
    for (const id of ['u1.d1.fill', 'u1.d4.list', 'u1.d5.rescue']) expect(nodeById(id)!.task).toBe(briefFor(id)!.guide);
    for (const id of ['u2.d13.plan', 'u3.d15.audit', 'u3.d19.nobuy']) expect(briefFor(id)?.guide).toBeNull();
  });

  it('show the goal the server counts', () => {
    expect(briefGoal(nodeById('u1.d1.fill')!)).toBe(FILL_TARGET);
    expect(FILL_TARGET).toBe(5);
    expect(briefGoal(nodeById('u1.d4.list')!)).toBe(1);
    expect(briefGoal(nodeById('u1.d5.rescue')!)).toBe(1);
    expect(briefGoal(nodeById('u2.d13.plan')!)).toBe(nodeById('u2.d13.plan')!.questions);
  });

  it('show the XP the server pays (backend progress.ts)', () => {
    expect(briefXp(nodeById('u1.d1.fill')!)).toEqual({ min: 25, max: 25 });
    expect(briefXp(nodeById('u1.d5.rescue')!)).toEqual({ min: 25, max: 25 });
    expect(briefXp(nodeById('u1.d4.list')!)).toEqual({ min: 10, max: 10 });
    const q = nodeById('u3.d15.audit')!.questions!;
    expect(briefXp(nodeById('u3.d15.audit')!)).toEqual({ min: 10, max: Math.min(20, 10 + 2 * q) });
  });
});

describe('guides', () => {
  const ANCHOR_HOMES: Record<string, string> = {
    'inventory.quickAdd': 'components/holo/QuickActionsFab.tsx',
    'shopping.addButton': 'screens/shopping/ShoppingListScreen.tsx',
    'rescue.card': 'screens/inventory/RescueMissionScreen.tsx',
  };

  it('ring a target that the real screen registers', () => {
    for (const g of Object.values(GUIDES)) {
      const file = ANCHOR_HOMES[g.anchor];
      expect(file).toBeDefined();
      expect(read(file)).toMatch(new RegExp(`id="${g.anchor.replace('.', '\\.')}"`));
    }
  });

  it('count progress from real data, capped at the goal', () => {
    expect(guideProgress('fill', { products: 3, listItems: 9, rescued: 9 })).toBe(3);
    expect(guideProgress('fill', { products: 12, listItems: 0, rescued: 0 })).toBe(5);
    expect(guideProgress('list', { products: 9, listItems: 2, rescued: 0 })).toBe(1);
    expect(guideProgress('rescue', { products: 9, listItems: 9, rescued: 0 })).toBe(0);
    expect(guideProgress('rescue', { products: 0, listItems: 0, rescued: 1 })).toBe(1);
  });

  it('name the one new thing', () => {
    expect(newest(new Set(['a']), [{ id: 'a', name: 'Eggs' }, { id: 'b', name: 'Milk' }])).toBe('Milk');
    expect(newest(new Set(['a']), [{ id: 'a', name: 'Eggs' }])).toBeNull();
  });
});
