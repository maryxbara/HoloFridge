/**
 * Coach testers (COACH_TESTER_IDS): offered weight.daily while coach_space is
 * off; everyone else is not.
 */

const mockFlag = { enabled: false };
jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockFlag, error: null }) }) }) }),
    rpc: jest.fn(),
  },
}));

import { COACH_SCOPES, GRANTABLE_SCOPES } from '../../src/bridge/links';
import { isCoachTester } from '../../src/coach/testers';
import { grantableScopes } from '../../src/routes/bridgeRoutes';

describe('coach testers', () => {
  const before = process.env.COACH_TESTER_IDS;
  afterEach(() => {
    if (before === undefined) delete process.env.COACH_TESTER_IDS;
    else process.env.COACH_TESTER_IDS = before;
    mockFlag.enabled = false;
  });

  it('reads comma-separated ids and never matches an empty id', () => {
    process.env.COACH_TESTER_IDS = ' a1 , b2,';
    expect(isCoachTester('a1')).toBe(true);
    expect(isCoachTester('b2')).toBe(true);
    expect(isCoachTester('c3')).toBe(false);
    expect(isCoachTester('')).toBe(false);
    expect(isCoachTester(undefined)).toBe(false);
  });

  it('with coach_space off only a tester is offered weight.daily', async () => {
    process.env.COACH_TESTER_IDS = 'tester';
    expect(await grantableScopes('tester')).toEqual([...GRANTABLE_SCOPES, ...COACH_SCOPES]);
    expect(await grantableScopes('someone')).toEqual(GRANTABLE_SCOPES);
    expect(await grantableScopes()).toEqual(GRANTABLE_SCOPES);
  });

  it('with coach_space on everyone is', async () => {
    mockFlag.enabled = true;
    expect(await grantableScopes('someone')).toEqual([...GRANTABLE_SCOPES, ...COACH_SCOPES]);
  });
});
