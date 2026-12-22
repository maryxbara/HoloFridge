/**
 * "Your plan" rows (S11, B5.10 group 2): one row per feature from the widget
 * registry and the entitlement table. Pure so the mapping is testable:
 *   on   — the widget is on Home / the feature is allowed on this plan
 *   off  — allowed, but the widget is not on Home
 *   lock — needs a higher tier; the row shows that tier's name, no upsell copy
 */

import type { PlanId, FeatureKey } from '@/features/subscription/plans';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { visibleWidgetKeys, tierAtLeast, WIDGETS, type WidgetKey } from '@/widgets/registry';

export type PlanRowState = 'on' | 'off' | 'lock';

export interface PlanRow {
  id: string;
  /** i18n key for the label. */
  labelKey: string;
  state: PlanRowState;
  /** Set when `state === 'lock'`. */
  requiredPlan?: PlanId;
  kind: 'widget' | 'feature';
  widgetKey?: WidgetKey;
}

/** Features that are not widgets but belong on the list (A11 "from the entitlement"). */
export const PLAN_FEATURE_ROWS: readonly { key: FeatureKey; labelKey: string }[] = [
  { key: 'kcal.log', labelKey: 'profile.yourPlan.features.kcal_log' },
  { key: 'meal.photo', labelKey: 'profile.yourPlan.features.meal_photo' },
  { key: 'recipes.swaps', labelKey: 'profile.yourPlan.features.swaps' },
  { key: 'recipes.adapt', labelKey: 'profile.yourPlan.features.adapt' },
  { key: 'recipes.meal_plan', labelKey: 'profile.yourPlan.features.meal_plan' },
];

export function buildPlanRows(plan: PlanId, homeWidgetKeys: readonly WidgetKey[]): PlanRow[] {
  const onHome = new Set(homeWidgetKeys);
  const widgets: PlanRow[] = visibleWidgetKeys().filter((key) => !WIDGETS[key].block).map((key) => {
    const def = WIDGETS[key];
    if (!tierAtLeast(plan, def.minTier)) {
      return { id: `widget:${key}`, labelKey: `widgets.names.${key}`, state: 'lock', requiredPlan: def.minTier, kind: 'widget', widgetKey: key };
    }
    return { id: `widget:${key}`, labelKey: `widgets.names.${key}`, state: onHome.has(key) ? 'on' : 'off', kind: 'widget', widgetKey: key };
  });
  const features: PlanRow[] = PLAN_FEATURE_ROWS.map(({ key, labelKey }) => {
    const check = canUseFeature(plan, key);
    if (check.allowed) return { id: `feature:${key}`, labelKey, state: 'on', kind: 'feature' };
    return { id: `feature:${key}`, labelKey, state: 'lock', requiredPlan: getRequiredPlan(key), kind: 'feature' };
  });
  return [...widgets, ...features];
}

// ---------------------------------------------------------------------------
// S20 — Profile v2 "Included in {{plan}}" toggle model (Part C8).
//
//   switch   — a real device/account switch; the row toggles it
//   included — the feature is simply part of the plan; shows on, opens its page
//   lock     — needs a higher tier; shows a quiet lock, no upsell copy
// ---------------------------------------------------------------------------

export type IncludedRowId = 'photo_meals' | 'holo_suggestions' | 'activity' | 'widgets' | 'substitutions';
export type IncludedKind = 'switch' | 'included' | 'lock';

export interface IncludedRow {
  id: IncludedRowId;
  labelKey: string;
  /** Optional second line (e.g. "Connect to show steps and workouts"). */
  subtitleKey?: string;
  kind: IncludedKind;
  /** Switch position / included = true / lock = false. */
  value: boolean;
  requiredPlan?: PlanId;
}

export interface IncludedContext {
  /** Guide suggestions switch (device-local). */
  guideEnabled: boolean;
  /** Health consent accepted and the OS store connected. */
  healthConnected: boolean;
  /** Phone Home Screen widgets show item names. */
  widgetDetails: boolean;
  platform: 'ios' | 'android' | 'web' | string;
}

/** "Apple Health" on iOS, "Health Connect" elsewhere (B5.8). */
export function activityLabelKey(platform: string): string {
  return platform === 'ios' ? 'profileV2.included.activity_ios' : 'profileV2.included.activity_android';
}

export function buildIncludedRows(plan: PlanId, ctx: IncludedContext): IncludedRow[] {
  const gated = (key: FeatureKey, row: Omit<IncludedRow, 'kind' | 'value' | 'requiredPlan'>, when: { kind: IncludedKind; value: boolean }): IncludedRow => {
    const check = canUseFeature(plan, key);
    if (check.allowed) return { ...row, ...when };
    return { ...row, kind: 'lock', value: false, requiredPlan: getRequiredPlan(key) };
  };

  return [
    gated('meal.photo', { id: 'photo_meals', labelKey: 'profileV2.included.photo_meals' }, { kind: 'included', value: true }),
    { id: 'holo_suggestions', labelKey: 'profileV2.included.holo_suggestions', kind: 'switch', value: ctx.guideEnabled },
    gated(
      'activity.widget',
      {
        id: 'activity',
        labelKey: activityLabelKey(ctx.platform),
        subtitleKey: ctx.healthConnected ? undefined : 'profileV2.included.activity_connect',
      },
      { kind: 'switch', value: ctx.healthConnected }
    ),
    gated('recipes.swaps', { id: 'substitutions', labelKey: 'profileV2.included.substitutions' }, { kind: 'included', value: true }),
  ];
}

/** Rows available on this plan first, locked rows after — the "below the tier" group. */
export function splitIncluded(rows: readonly IncludedRow[]): { available: IncludedRow[]; locked: IncludedRow[] } {
  return { available: rows.filter((r) => r.kind !== 'lock'), locked: rows.filter((r) => r.kind === 'lock') };
}

/** "MB" from a name, or the first letter of the email, or "?" */
export function initials(name: string | null | undefined, email: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1 && parts[0].length > 0) return parts[0].slice(0, 2).toUpperCase();
  const e = (email ?? '').trim();
  return e ? e[0].toUpperCase() : '?';
}

export interface PlanCardMetaInput {
  /** ISO date of the next renewal, when the subscription exposes one. */
  renewsAt?: string | null;
  familySeats?: number;
  /** Members in the user's family group, when any. */
  familyMembers?: number;
}

/** Second line of the plan card: renewal (when known) and the household size. */
export function planCardMeta(input: PlanCardMetaInput): { renewsAt: Date | null; familyOf: number } {
  const renews = input.renewsAt ? new Date(input.renewsAt) : null;
  const familyOf = Math.max(1, input.familyMembers ?? 0, input.familySeats ?? 0);
  return { renewsAt: renews && !Number.isNaN(renews.getTime()) ? renews : null, familyOf };
}
