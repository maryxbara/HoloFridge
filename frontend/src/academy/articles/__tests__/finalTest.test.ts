jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/academy/api', () => ({ token: () => undefined, wrap: (x: unknown) => x }));
jest.mock('@/services/supabase', () => ({ supabase: {} }));
import { finalQuestions } from '../api';

const card = (slug: string, n: number) => ({ slug, game: { xp: { base: 10, perCorrect: 2 }, questions: Array.from({ length: n }, () => ({ type: 'tf' })) } }) as any;

describe('course final test', () => {
  it('takes one question per card in turn, up to ten', () => {
    const qs = finalQuestions([card('a', 3), card('b', 3), card('c', 3), card('d', 3)]);
    expect(qs).toHaveLength(10);
    expect(qs.slice(0, 4).map((x) => `${x.card.slug}${x.index}`)).toEqual(['a0', 'b0', 'c0', 'd0']);
    expect(qs[4]).toMatchObject({ index: 1 });
  });
  it('stops when the course runs out', () => {
    expect(finalQuestions([card('a', 2), card('b', 1), { slug: 'x', game: null } as any])).toHaveLength(3);
  });
});
