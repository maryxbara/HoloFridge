/**
 * Academy analytics live in user_events (spec 17). The achievement readers
 * that read every event type skip academy_* inside the query, before the
 * 5,000-row cap, so Academy rows never push kitchen events out of it.
 */
type Op = [string, unknown[]];
const mockCalls: { table: string; ops: Op[] }[] = [];

function mockChain(rec: { table: string; ops: Op[] }): any {
  return new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then') return (resolve: (v: unknown) => void) => resolve({ data: rec.table === 'user_achievements' ? [] : [], error: null, count: 0 });
      return (...args: unknown[]) => {
        rec.ops.push([String(prop), args]);
        return mockChain(rec);
      };
    },
  });
}

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const rec = { table, ops: [] as Op[] };
      mockCalls.push(rec);
      return mockChain(rec);
    },
    rpc: () => mockChain({ table: 'rpc', ops: [] }),
  },
}));
jest.mock('../../src/config/redis', () => ({ getRedisClient: () => null }));
jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../src/services/fxRateService', () => ({ getRate: async () => 1 }));
jest.mock('../../src/utils/userTier', () => {
  const actual = jest.requireActual('../../src/utils/userTier');
  return { ...actual, getUserPlan: async () => 'free', getUsageCount: async () => 0 };
});

import { getAchievementsV2 } from '../../src/services/achievementsV2Service';
import { getAchievementProgress } from '../../src/services/achievementService';

const U = '00000000-0000-4000-8000-0000000000aa';

function eventReads() {
  return mockCalls.filter((c) => c.table === 'user_events' && c.ops.some(([m]) => m === 'limit'));
}

function skipsAcademyBeforeLimit(ops: Op[]): boolean {
  const not = ops.findIndex(([m, a]) => m === 'not' && a[0] === 'event_type' && a[1] === 'like' && a[2] === 'academy_%');
  const limit = ops.findIndex(([m]) => m === 'limit');
  return not >= 0 && limit > not;
}

beforeEach(() => {
  mockCalls.length = 0;
});

describe('achievement readers skip Academy analytics', () => {
  it('achievements v2 reads user_events without academy_* before its cap', async () => {
    await getAchievementsV2(U).catch(() => undefined);
    const reads = eventReads();
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) {
      expect(r.ops).toContainEqual(['eq', ['user_id', U]]);
      expect(skipsAcademyBeforeLimit(r.ops)).toBe(true);
    }
  });

  it('achievement progress reads user_events without academy_* before its cap', async () => {
    await getAchievementProgress(U).catch(() => undefined);
    const reads = eventReads();
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) expect(skipsAcademyBeforeLimit(r.ops)).toBe(true);
  });
});
