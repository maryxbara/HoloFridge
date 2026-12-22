/**
 * S20 Profile v2 smoke: header initials, plan card line, Included list wiring
 * (switch toggles, included row opens, locked row and See plans go to pricing),
 * and the "every legacy setting still reachable" checklist against the screen.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', divider: '#333', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
    shadows: { level1: {} },
  }),
}));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Stub = (p: any) => React.createElement(View, p, p.children);
  return { __esModule: true, default: Stub, Circle: Stub };
});
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
// `@/widgets/registry` reads feature flags (S21); the real module pulls the API
// client and i18n into a test that mocks react-i18next.
jest.mock('@/services/featureFlags', () => ({
  isFeatureEnabled: () => false,
}));

import { ProfileHeader } from '../ProfileHeader';
import { PlanCardV2 } from '../PlanCardV2';
import { IncludedList } from '../IncludedList';
import { buildIncludedRows } from '@/screens/profile/yourPlan';

function textOf(r: TestRenderer.ReactTestRenderer, testID: string): string {
  const { Text } = require('react-native');
  const root = r.root.findAll((n) => n.props.testID === testID)[0];
  if (!root) throw new Error(`no node ${testID}`);
  const texts = root.type === Text ? [root] : root.findAllByType(Text);
  return texts.map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? ''))).join(' | ');
}

function press(r: TestRenderer.ReactTestRenderer, testID: string) {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${testID}`);
  act(() => node.props.onPress());
}

let renderer: TestRenderer.ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe('S20 Profile v2 components', () => {
  it('header shows initials when there is no photo', () => {
    act(() => {
      renderer = TestRenderer.create(<ProfileHeader name="Mariia Baranauskas" email="mariia@holo.app" />);
    });
    expect(textOf(renderer!, 'profile-header-avatar')).toBe('MB');
    expect(textOf(renderer!, 'profile-header-name')).toBe('Mariia Baranauskas');
    expect(renderer!.root.findAllByProps({ testID: 'profile-header-rank' })).toHaveLength(0);
    expect(renderer!.root.findAllByProps({ testID: 'profile-header-ring' })).toHaveLength(0);
  });

  it('header shows the chef rank line and the ring to the next rank when given one', () => {
    const onRankPress = jest.fn();
    act(() => {
      renderer = TestRenderer.create(
        <ProfileHeader name="Mariia" rank={{ level: 3, name: 'Sous-chef', progress: 0.4 }} onRankPress={onRankPress} />,
      );
    });
    expect(textOf(renderer!, 'profile-header-rank')).toBe('profileV2.rank.line:{"rank":"Sous-chef","level":3}');
    expect(renderer!.root.findAllByProps({ testID: 'profile-header-ring' }).length).toBeGreaterThan(0);
    act(() => { renderer!.root.findByProps({ testID: 'profile-header-rank' }).props.onPress(); });
    expect(onRankPress).toHaveBeenCalled();
  });

  it('plan card: plan name, household line, Manage on Premium / See plans below', () => {
    const onManage = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<PlanCardV2 planId="premium" familySeats={1} familyMembers={2} onManage={onManage} />);
    });
    expect(textOf(renderer!, 'plan-card-v2-name')).toBe('subscription.planName.premium');
    expect(textOf(renderer!, 'plan-card-v2-meta')).toBe('profileV2.plan.family_of:{"count":2}');
    expect(textOf(renderer!, 'plan-card-v2-manage')).toBe('profileV2.plan.manage');
    press(renderer!, 'plan-card-v2-manage');
    expect(onManage).toHaveBeenCalledTimes(1);

    act(() => renderer!.unmount());
    act(() => {
      renderer = TestRenderer.create(<PlanCardV2 planId="free" renewsAt="2026-11-06T00:00:00Z" onManage={onManage} />);
    });
    expect(textOf(renderer!, 'plan-card-v2-manage')).toBe('profileV2.plan.see_plans');
    expect(textOf(renderer!, 'plan-card-v2-meta')).toContain('profileV2.plan.renews');
  });

  it('plan card below Premium without a renewal says who it is for once, on the footer', () => {
    act(() => {
      renderer = TestRenderer.create(<PlanCardV2 planId="standard" onManage={jest.fn()} />);
    });
    expect(renderer!.root.findAllByProps({ testID: 'plan-card-v2-meta' })).toHaveLength(0);
    expect(textOf(renderer!, 'plan-card-v2-footer')).toBe('profileV2.plan.family_of:{"count":1}');
  });

  it('included list: switches toggle, included rows open, locked rows and See plans go to pricing', () => {
    const onToggle = jest.fn();
    const onOpen = jest.fn();
    const onSeePlans = jest.fn();
    const rows = buildIncludedRows('standard', { guideEnabled: true, healthConnected: false, widgetDetails: true, platform: 'ios' });
    act(() => {
      renderer = TestRenderer.create(<IncludedList planId="standard" rows={rows} onToggle={onToggle} onOpen={onOpen} onSeePlans={onSeePlans} />);
    });
    const sw = renderer!.root.findAll((n) => n.props.testID === 'included-row-holo_suggestions-switch' && typeof n.props.onValueChange === 'function')[0];
    act(() => sw.props.onValueChange(false));
    expect(onToggle).toHaveBeenCalledWith('holo_suggestions', false);

    press(renderer!, 'included-row-substitutions');
    expect(onOpen).toHaveBeenCalledWith('substitutions');

    press(renderer!, 'included-row-photo_meals');
    expect(onSeePlans).toHaveBeenCalledWith('premium');
    press(renderer!, 'included-see-plans-link');
    expect(onSeePlans).toHaveBeenCalledTimes(2);

    // 9 Oct redesign (profile-tabs-02-plan): included-only rows are plain rows
    // with a chevron, no switch; the activity row reads Connect in turquoise.
    expect(renderer!.root.findAll((n) => n.props.testID === 'included-row-substitutions-switch')).toHaveLength(0);

    act(() => renderer!.unmount());
    const premiumRows = buildIncludedRows('premium', { guideEnabled: true, healthConnected: false, widgetDetails: true, platform: 'ios' });
    act(() => {
      renderer = TestRenderer.create(<IncludedList planId="premium" rows={premiumRows} onToggle={onToggle} onOpen={onOpen} onSeePlans={onSeePlans} />);
    });
    expect(textOf(renderer!, 'included-row-activity')).toContain('profileV2.included.connect');
    press(renderer!, 'included-row-activity');
    expect(onToggle).toHaveBeenCalledWith('activity', true);
    // Photo meals shows no allowance count (Mariia, 15 Oct).
    expect(textOf(renderer!, 'included-row-photo_meals')).not.toContain('left_month');
  });

  it('safety: the v2 body (level card, plan, awards, settings page) renders only behind profile_v2; flag off = the legacy Profile', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../../screens/profile/ProfileScreen.tsx'), 'utf8');
    expect(src).toMatch(/const profileV2Active = isFeatureEnabled\('profile_v2'\) && !!session;/);
    expect(src).toMatch(/const showLegacy = !profileV2Active;/);
    const v2Start = src.indexOf('{profileV2Active && (');
    const v2End = src.indexOf('{!profileV2Active && (<>');
    expect(v2Start).toBeGreaterThan(0);
    expect(v2End).toBeGreaterThan(v2Start);
    const v2Body = src.slice(v2Start, v2End);
    // 26 Nov 2026: the plan card and Included left the page (they live in Settings).
    for (const el of ['<LevelCard', '<AchievementsStrip', '<AppearancePicker']) expect(v2Body).toContain(el);
    // Nothing from the v2 body leaks outside its guard.
    const outside = src.slice(0, v2Start) + src.slice(v2End);
    for (const el of ['<LevelCard', '<AchievementsStrip', '<AppearancePicker', '<PlanCardV2']) expect(outside).not.toContain(el);
  });

  it('checklist: every legacy setting row still exists in ProfileScreen and is reachable under All settings', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../../screens/profile/ProfileScreen.tsx'), 'utf8');
    const legacyLabels = [
      'profile.dietType', 'profile.allergies', 'profile.language', 'profile.country', 'profile.budgetModal.currency',
      'profile.amountDisplay.title', 'productSizes.title', 'tour.restartRow', 'profile.notifications',
      'profile.expiryEstimate.title', 'profile.autoCleanup.title', 'profile.mealPlanAutoClear.title',
      'profile.shoppingList.title', 'settings.widget_details', 'profile.defaultServings.title', 'profile.appearance',
      'trainer.title', 'profile.connectedHealth', 'profile.username', 'profile.changePassword', 'aiConsent.settingsLabel',
      'profile.viewPrivacyPolicy', 'profile.privacyData.title', 'aboutScreen.title', 'profile.support',
      'profile.family.title', 'profile.deleteMyData', 'profile.deleteAccount', 'profile.logout',
      'profile.insights.title', 'achievements.title', 'profile.myRecipes',
    ];
    for (const key of legacyLabels) expect(src).toContain(`t('${key}'`);
    // Under v2 the "All settings" row opens the full page in place of the Profile
    // (profile-v3-04-all-settings); the legacy groups render only when the flag is off.
    expect(src).toContain("testID=\"profile-v2-all-settings\"");
    expect(src).toContain('const showLegacy = !profileV2Active;');
    expect(src).toContain('{showLegacy && (<>');
    expect(src).toContain('{profileV2Active && showAllSettings ? (');
    expect(src).toContain('<AllSettingsList');
    // Every legacy destination that is not on the Progress tab has a row on the All settings page.
    const groupsStart = src.indexOf('const allSettingsGroups: SettingsGroupSpec[]');
    const groupsEnd = src.indexOf('return groups;', groupsStart);
    expect(groupsStart).toBeGreaterThan(0);
    const groups = src.slice(groupsStart, groupsEnd);
    for (const id of ['country', 'currency', 'expiry', 'product_rules', 'auto_cleanup', 'default_servings', 'amounts', 'meal_plan', 'shopping_list', 'home_details',
      'password', 'ai_features', 'username', 'family', 'health', 'diet', 'notifications', 'language', 'appearance', 'holo_grade', 'trainer',
      'privacy_data', 'privacy_policy', 'terms', 'about', 'support', 'restart_tour', 'delete_data', 'delete_account']) {
      expect(groups).toContain(`id: '${id}'`);
    }
    // Mockup order: Kitchen, Plans & lists, Account first.
    expect(groups.indexOf("key: 'kitchen'")).toBeLessThan(groups.indexOf("key: 'plans_lists'"));
    expect(groups.indexOf("key: 'plans_lists'")).toBeLessThan(groups.indexOf("key: 'account'"));
    // The six v2 rows.
    for (const id of ['family', 'diet', 'notifications', 'privacy', 'language', 'about']) expect(src).toContain(`testID="profile-v2-${id}"`);
    // App group: "Restart guide" sits right above "All settings".
    expect(src.indexOf('testID="profile-v2-restart-guide"')).toBeGreaterThan(src.indexOf('testID="profile-v2-language"'));
    expect(src.indexOf('testID="profile-v2-restart-guide"')).toBeLessThan(src.indexOf('testID="profile-v2-all-settings"'));
  });
});
