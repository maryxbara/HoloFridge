import { FREE_TRIAL, isTrialOfferSource, trialOffer } from '../trialOffer';

describe('free trial is off (17 Nov 2026)', () => {
  it('no source opens the trial sheet and no price shows a trial', () => {
    expect(FREE_TRIAL.enabled).toBe(false);
    expect(isTrialOfferSource('post_wow')).toBe(false);
    expect(trialOffer({ display: '€49,99', introOffer: { kind: 'free_trial', days: 7 } } as any, true, false)).toEqual({ kind: 'billed', price: '€49,99' });
  });
});
