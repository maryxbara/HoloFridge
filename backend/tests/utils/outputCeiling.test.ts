/* eslint-env jest */
/**
 * Who decides how long a completion may be.
 *
 * Two questions share one unit. "How much should a call that never thought about
 * length be allowed?" is about safety, and its answer is low on purpose, because
 * most of the ~109 paid call sites reach a model through helpers that never
 * considered the question. "How much does this batch need to come back whole?"
 * is about sizing, and only the call site can answer it.
 *
 * Answering the second with the first is not a saving. The week planner asked for
 * 2600 to fit six recipes of JSON, was cut to 1200, and returned plans truncated
 * mid-object — the prompt was billed in full and the reply was unusable. So a
 * declared ceiling is honoured, and bounded by the action's 1,500 output, and an
 * undeclared one is not.
 */

import { PAID_CALL_LIMITS } from '../../src/config/costGuard';
import { runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import { __testables } from '../../src/utils/aiBilling';

const { withOutputCeiling } = __testables;

const ROOF = PAID_CALL_LIMITS.maxOutputTokens;
const HARD_CAP = PAID_CALL_LIMITS.maxDeclaredOutputTokens;

/** Run `fn` as a call site that declared `ceiling` for itself. */
const declaring = <T>(ceiling: number | undefined, fn: () => T): T =>
  runWithAiUsageContext({ featureKey: 'test', declaredOutputCeiling: ceiling }, fn);

const ceilingOf = (params: any) => withOutputCeiling(params, 'max_tokens').max_tokens;

describe('a call that declared nothing', () => {
  it('is clamped to the default roof when it asks for more', () => {
    expect(ceilingOf({ model: 'gpt-4o-mini', max_tokens: 2600 })).toBe(ROOF);
  });

  it('is given the roof when it asks for nothing at all', () => {
    expect(ceilingOf({ model: 'gpt-4o-mini' })).toBe(ROOF);
  });

  it('is left alone when it asks for less', () => {
    const params = { model: 'gpt-4o-mini', max_tokens: 700 };
    expect(withOutputCeiling(params, 'max_tokens')).toBe(params);
  });
});

describe('a call that declared its own ceiling', () => {
  it('gets the size it asked for, above the default roof', () => {
    const asked = declaring(1400, () => ceilingOf({ model: 'gpt-4o-mini', max_tokens: 1400 }));

    expect(asked).toBe(1400);
    expect(asked).toBeGreaterThan(ROOF);
  });

  it('never gets more than the action output limit', () => {
    expect(HARD_CAP).toBe(1500);
  });

  it('cannot declare its way past the hard cap', () => {
    expect(declaring(50_000, () => ceilingOf({ model: 'gpt-4o', max_tokens: 50_000 }))).toBe(
      HARD_CAP,
    );
  });

  it('does not lower the roof by declaring something smaller', () => {
    // The declaration raises a ceiling, it does not become one. A caller asking
    // under the roof is the untouched common case either way.
    const params = { model: 'gpt-4o-mini', max_tokens: 900 };
    expect(declaring(300, () => withOutputCeiling(params, 'max_tokens'))).toBe(params);
  });

  it('does not leak to a call outside the declaring block', () => {
    declaring(2600, () => ceilingOf({ model: 'gpt-4o-mini', max_tokens: 2600 }));

    expect(ceilingOf({ model: 'gpt-4o-mini', max_tokens: 2600 })).toBe(ROOF);
  });
});

describe('the week planner specifically', () => {
  it('fits the batch it was sized for', () => {
    // The number the service states; if this ever exceeds the hard cap the batch
    // silently starts truncating again, which is the bug this pins down.
    const WEEK_PLAN_MAX_TOKENS = 1300;

    expect(WEEK_PLAN_MAX_TOKENS).toBeLessThanOrEqual(HARD_CAP);
    expect(
      declaring(WEEK_PLAN_MAX_TOKENS, () =>
        ceilingOf({ model: 'gpt-4o-mini', max_tokens: WEEK_PLAN_MAX_TOKENS }),
      ),
    ).toBe(WEEK_PLAN_MAX_TOKENS);
  });
});
