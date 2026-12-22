import { buildPlanRows } from '../yourPlan';

describe('buildPlanRows (S11 "Your plan")', () => {
  it('Free: Phase 1 widgets are on/off by Home layout; AI features stay locked', () => {
    const rows = buildPlanRows('free', ['fridge']);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId['widget:fridge']).toMatchObject({ state: 'on', kind: 'widget' });
    expect(byId['widget:shopping']).toMatchObject({ state: 'off' });
    expect(byId['widget:kcal']).toMatchObject({ state: 'off' });
    expect(byId['widget:activity']).toMatchObject({ state: 'off' });
    expect(byId['widget:recipes']).toMatchObject({ state: 'off' });
    expect(byId['widget:meal_plan']).toMatchObject({ state: 'off' });
    expect(byId['feature:kcal.log']).toMatchObject({ state: 'lock', requiredPlan: 'standard' });
    expect(byId['feature:meal.photo']).toMatchObject({ state: 'lock', requiredPlan: 'premium' });
    // No phase-2/3 widgets appear: no placeholder rows.
    expect(rows.some((r) => r.id === 'widget:water' || r.id === 'widget:weight' || r.id === 'widget:sleep')).toBe(false);
  });

  it('Standard: kcal and swaps on, Premium features still locked', () => {
    const byId = Object.fromEntries(buildPlanRows('standard', ['fridge', 'kcal', 'shopping']).map((r) => [r.id, r]));
    expect(byId['widget:kcal'].state).toBe('on');
    expect(byId['feature:kcal.log'].state).toBe('on');
    expect(byId['feature:recipes.swaps'].state).toBe('on');
    expect(byId['feature:recipes.adapt']).toMatchObject({ state: 'lock', requiredPlan: 'premium' });
  });

  it('Premium: nothing locked; a widget not on Home reads Off', () => {
    const rows = buildPlanRows('premium', ['kcal', 'fridge']);
    expect(rows.every((r) => r.state !== 'lock')).toBe(true);
    expect(rows.find((r) => r.id === 'widget:activity')?.state).toBe('off');
    expect(rows.find((r) => r.id === 'feature:recipes.meal_plan')?.state).toBe('on');
  });
});

// ---------------------------------------------------------------------------
// S20 — Profile v2 toggle model, header initials, plan card meta
// ---------------------------------------------------------------------------
import { activityLabelKey, buildIncludedRows, initials, planCardMeta, splitIncluded } from '../yourPlan';

const ctx = { guideEnabled: true, healthConnected: false, widgetDetails: true, platform: 'ios' };

describe('buildIncludedRows (S20 "Included in")', () => {
  it('Free: switches stay switches, AI and Standard-only features stay locked', () => {
    const rows = buildIncludedRows('free', ctx);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.photo_meals).toMatchObject({ kind: 'lock', value: false, requiredPlan: 'premium' });
    expect(byId.holo_suggestions).toMatchObject({ kind: 'switch', value: true });
    expect(byId.activity).toMatchObject({ kind: 'switch', value: false, subtitleKey: 'profileV2.included.activity_connect' });
    expect(byId.widgets).toBeUndefined(); // phone-widget details left the list (Mariia, 8 Oct)
    expect(byId.substitutions).toMatchObject({ kind: 'lock', requiredPlan: 'standard' });
    const { available, locked } = splitIncluded(rows);
    expect(available.map((r) => r.id)).toEqual(['holo_suggestions', 'activity']);
    expect(locked.map((r) => r.id)).toEqual(['photo_meals', 'substitutions']);
  });

  it('Standard: substitutions included; photo still locked; activity is a switch', () => {
    const byId = Object.fromEntries(buildIncludedRows('standard', ctx).map((r) => [r.id, r]));
    expect(byId.substitutions).toMatchObject({ kind: 'included', value: true });
    expect(byId.photo_meals.kind).toBe('lock');
    expect(byId.activity).toMatchObject({ kind: 'switch', value: false });
  });

  it('Premium: nothing locked; activity is a real switch that reflects the connection and explains itself when off', () => {
    const off = Object.fromEntries(buildIncludedRows('premium', ctx).map((r) => [r.id, r]));
    expect(Object.values(off).every((r) => r.kind !== 'lock')).toBe(true);
    expect(off.activity).toMatchObject({ kind: 'switch', value: false, subtitleKey: 'profileV2.included.activity_connect' });
    const on = Object.fromEntries(buildIncludedRows('premium', { ...ctx, healthConnected: true, guideEnabled: false, widgetDetails: false }).map((r) => [r.id, r]));
    expect(on.activity).toMatchObject({ kind: 'switch', value: true });
    expect(on.activity.subtitleKey).toBeUndefined();
    expect(on.holo_suggestions.value).toBe(false);
    expect(on.photo_meals).toMatchObject({ kind: 'included', value: true });
  });

  it('platform label: Apple Health on iOS, Health Connect elsewhere', () => {
    expect(activityLabelKey('ios')).toBe('profileV2.included.activity_ios');
    expect(activityLabelKey('android')).toBe('profileV2.included.activity_android');
    expect(buildIncludedRows('premium', { ...ctx, platform: 'android' }).find((r) => r.id === 'activity')?.labelKey).toBe('profileV2.included.activity_android');
  });
});

describe('initials / planCardMeta (S20)', () => {
  it('initials from two names, one name, email, nothing', () => {
    expect(initials('Mariia Baranauskas', 'm@holo.app')).toBe('MB');
    expect(initials('Mariia', null)).toBe('MA');
    expect(initials('', 'mariia@holo.app')).toBe('M');
    expect(initials(null, null)).toBe('?');
  });

  it('household = max(seats, members) never below 1; renewal only when parsable', () => {
    expect(planCardMeta({ familySeats: 1, familyMembers: 2 }).familyOf).toBe(2);
    expect(planCardMeta({ familySeats: 4, familyMembers: 2 }).familyOf).toBe(4);
    expect(planCardMeta({}).familyOf).toBe(1);
    expect(planCardMeta({ renewsAt: '2026-11-06' }).renewsAt?.getUTCDate()).toBe(6);
    expect(planCardMeta({ renewsAt: 'soon' }).renewsAt).toBeNull();
    expect(planCardMeta({ renewsAt: null }).renewsAt).toBeNull();
  });
});
