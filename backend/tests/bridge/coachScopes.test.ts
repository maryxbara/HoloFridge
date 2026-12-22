import { COACH_SCOPES, GRANTABLE_SCOPES, changeableScopes, checkScopes } from '../../src/bridge/links';
import { collectSummaries, type SummaryBuilder } from '../../src/bridge/summaries';

describe('weight.daily (Coach space)', () => {
  it('is not grantable by default, only with the coach scopes added', () => {
    expect(checkScopes(['training_plan.write', 'weight.daily'])).toMatchObject({ ok: false, reason: 'not_grantable' });
    expect(checkScopes(['training_plan.write', 'weight.daily'], [...GRANTABLE_SCOPES, ...COACH_SCOPES])).toMatchObject({ ok: true });
  });

  it('with coach_space off a held weight grant can be kept or dropped, never newly granted', () => {
    const changeable = (held: string[]) => changeableScopes(GRANTABLE_SCOPES, held);
    expect(checkScopes(['training_plan.write', 'weight.daily'], changeable(['training_plan.write', 'weight.daily']))).toMatchObject({ ok: true });
    expect(checkScopes(['training_plan.write'], changeable(['training_plan.write', 'weight.daily']))).toMatchObject({ ok: true, scopes: ['training_plan.write'] });
    expect(checkScopes(['training_plan.write', 'weight.daily'], changeable(['training_plan.write']))).toMatchObject({ ok: false, reason: 'not_grantable' });
    expect(changeableScopes([...GRANTABLE_SCOPES, ...COACH_SCOPES], ['weight.daily'])).toEqual([...GRANTABLE_SCOPES, ...COACH_SCOPES]);
  });

  it('photos are never a scope', () => {
    expect(checkScopes(['photos'], [...GRANTABLE_SCOPES, ...COACH_SCOPES])).toMatchObject({ ok: false, reason: 'unknown_scope' });
  });

  it('a weight summary is built only for a link that grants weight.daily', async () => {
    const weight = jest.fn<ReturnType<SummaryBuilder>, Parameters<SummaryBuilder>>(async () => ({ weight_kg: 70 }));
    const none: SummaryBuilder = async () => null;
    const builders = { activity: none, nutrition: none, sleep: none, weight };
    const link = (scopes: string[]) => ({ user_id: 'u1', scopes_granted: scopes }) as never;

    expect(await collectSummaries(link(['training_plan.write']), '2026-11-11', builders)).toEqual([]);
    expect(weight).not.toHaveBeenCalled();

    expect(await collectSummaries(link(['weight.daily']), '2026-11-11', builders)).toEqual([
      { kind: 'weight', scope: 'weight.daily', payload: { kind: 'weight', date: '2026-11-11', summary: { weight_kg: 70 } } },
    ]);
  });
});
