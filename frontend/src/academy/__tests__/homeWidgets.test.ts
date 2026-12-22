/**
 * Home widgets (board 4): the certificate card follows today's unit through
 * progress, its exam and its certificate; the rank card is the Academy XP
 * total with the existing ranks; the trainer card only exists with a link.
 * Preview v2 seeds the Unit 2 and Unit 3 exams with the same rules.
 */

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { levelProgress } from '@/achievements/catalog';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import { PATH } from '../path';
import { certificateWidget, rankWidget, trainerWidget, unitProgress } from '../homeWidgets';
import { previewCertificate, previewLesson } from '../preview';
import type { AcademyState } from '../lesson';
import content from '../content/taskQuestions.json';

const unitNodes = (unit: string) => PATH.units.find((u) => u.id === unit)!.nodes.filter((n) => n.kind !== 'test').map((n) => n.id);
const state = (day: number, done: string[], certs: { subject: string; level: string }[] = [], xp = 0) =>
  ({ xp, today: { current_day: day }, completions: done.map((node_id) => ({ node_id })), v2: { certificates: certs.map((c) => previewCertificate(c.subject, c.level)), exams: [] } }) as unknown as AcademyState;

describe('certificate widget', () => {
  it('shows the unit of today: its progress, then the exam, then the earned certificate', () => {
    const u2 = unitNodes('u2');
    const p = certificateWidget(state(9, [u2[0]]));
    expect(p).toMatchObject({ kind: 'progress', done: 1, total: u2.length, exam: { node: 'u2.test', subject: 'cooking', level: 'foundations' } });
    expect(certificateWidget(state(14, u2))).toMatchObject({ kind: 'exam', exam: { node: 'u2.test', questions: 10, pass: 8 } });
    expect(certificateWidget(state(14, u2, [{ subject: 'fridge', level: 'foundations' }, { subject: 'cooking', level: 'foundations' }]))).toEqual({
      kind: 'earned',
      exam: expect.objectContaining({ node: 'u2.test' }),
      count: 2,
      total: 20,
    });
    expect(certificateWidget(state(16, [], [{ subject: 'cooking', level: 'foundations' }]))).toMatchObject({ kind: 'progress', done: 0, exam: { node: 'u3.test', subject: 'fridge', level: 'applied' } });
  });

  it('counts completions still waiting to send, and has nothing before the state loads', () => {
    const u1 = unitNodes('u1');
    expect(certificateWidget(state(7, u1.slice(1)), [{ node_id: u1[0] }])).toMatchObject({ kind: 'exam', exam: { node: 'u1.test' } });
    expect(certificateWidget(null)).toBeNull();
    expect(unitProgress(8, new Set(['u2.d8.oil']))).toEqual({ done: 1, total: unitNodes('u2').length });
  });
});

describe('rank widget', () => {
  it('is the Academy XP total with the existing rank names and thresholds, and the streak as read', () => {
    const p = levelProgress(930);
    expect(rankWidget(930, 12)).toEqual({ rankKey: p.rank.key, xp: 930, next: { key: p.nextRank!.key, xp: p.nextRankAt! - 930 }, streak: 12 });
    expect(rankWidget(930, null).streak).toBeNull();
    expect(rankWidget(1e6, 30)).toMatchObject({ rankKey: 'maitre', next: null });
  });
});

describe('trainer widget', () => {
  const msg = (m: Partial<ThreadMessage>): ThreadMessage =>
    ({ id: 'm', btMessageId: 'b', sender: 'trainer', kind: 'text', cardType: null, body: {}, replyToBtId: null, clientAction: null, delivery: 'sent', createdAt: '', readAt: null, ...m }) as ThreadMessage;
  const thread = (messages: ThreadMessage[], link: unknown = { trainerName: ' Anna ' }, unreadCount = 2) => ({ link, threadId: 't', btThreadId: 'bt', unreadCount, messages }) as unknown as ThreadState;

  it('only exists with a connected trainer', () => {
    expect(trainerWidget(null)).toBeNull();
    expect(trainerWidget(thread([], null))).toBeNull();
  });

  it('shows the newest trainer message in one line, and a button only for a card not acted on', () => {
    const card = msg({ kind: 'card', body: { title: 'A new\n meal plan' } });
    expect(trainerWidget(thread([msg({ body: { text: 'Hi' } }), card, msg({ sender: 'client', body: { text: 'Thanks' } })]))).toEqual({ name: 'Anna', line: 'A new meal plan', unread: 2, action: true });
    expect(trainerWidget(thread([{ ...card, clientAction: 'accepted' }]))!.action).toBe(false);
    expect(trainerWidget(thread([msg({ body: { text: 'See you' } })], { trainerName: '' }, 0))).toEqual({ name: null, line: 'See you', unread: 0, action: false });
  });
});

describe('Preview v2 unit 2 and 3 exams', () => {
  const unitOfTask = new Map(content.tasks.map((t) => [t.id, t.node.split('.')[0]]));
  it.each([
    ['exam_u2', 'u2'],
    ['exam_u3', 'u3'],
  ] as const)('%s asks 10 questions, 8 to pass, with one match and one spot from its own unit', (id, unit) => {
    const l = previewLesson(id, '2026-11-09', {}).lesson;
    expect(l.questions).toHaveLength(10);
    expect(new Set(l.questions.map((q) => q.key)).size).toBe(10);
    const tasks = l.questions.filter((q) => !/^L\d/.test(q.template));
    expect(tasks.map((q) => q.template).sort()).toEqual(['match', 'spot']);
    for (const q of tasks) expect(unitOfTask.get(q.key.split(':')[1])).toBe(unit);
  });
});
