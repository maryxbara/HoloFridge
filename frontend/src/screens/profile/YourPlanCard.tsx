/**
 * "Your plan" (S11, B5.10 group 2). Rows come from `buildPlanRows`; a widget
 * row opens Edit Home, a locked row opens Pricing with the tier that unlocks it,
 * a feature row that is on does nothing (it is a statement, not a button).
 */

import React, { useEffect, useMemo } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useWidgetLayoutStore } from '@/widgets/useWidgetLayoutStore';
import { SectionCard, SettingRow } from './ProfileRows';
import { buildPlanRows, type PlanRow } from './yourPlan';

const WIDGET_ICONS: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  fridge: 'snow-outline',
  kcal: 'flame-outline',
  activity: 'walk-outline',
  shopping: 'cart-outline',
  recipes: 'restaurant-outline',
};
const FEATURE_ICONS: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  'feature:kcal.log': 'add-circle-outline',
  'feature:meal.photo': 'camera-outline',
  'feature:recipes.swaps': 'swap-horizontal-outline',
  'feature:recipes.adapt': 'sparkles-outline',
  'feature:recipes.meal_plan': 'calendar-outline',
};

export const YourPlanCard: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const plan = useSubscriptionStore((s) => s.planId);
  const layout = useWidgetLayoutStore((s) => s.layout);
  const status = useWidgetLayoutStore((s) => s.status);
  const load = useWidgetLayoutStore((s) => s.load);

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const rows = useMemo(() => buildPlanRows(plan, layout.map((w) => w.widget_key)), [plan, layout]);

  const onRow = (row: PlanRow) => {
    if (row.state === 'lock' && row.requiredPlan) {
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: row.id, requiredPlan: row.requiredPlan });
      return;
    }
    if (row.kind === 'widget') navigation.navigate('EditHome');
  };

  const valueFor = (row: PlanRow) => {
    if (row.state === 'lock') return t(`subscription.planName.${row.requiredPlan}`);
    return row.state === 'on' ? t('profile.yourPlan.on') : t('profile.yourPlan.off');
  };

  return (
    <SectionCard title={t('profile.yourPlan.title')}>
      {rows.map((row) => (
        <TouchableOpacity key={row.id} onPress={() => onRow(row)} activeOpacity={0.7} disabled={row.state === 'on' && row.kind === 'feature'} testID={`plan-row-${row.id}`}>
          <SettingRow
            label={t(row.labelKey)}
            value={valueFor(row)}
            valueColor={row.state === 'on' ? colors.deepTurquoise : undefined}
            icon={row.kind === 'widget' ? WIDGET_ICONS[row.widgetKey ?? ''] ?? 'apps-outline' : FEATURE_ICONS[row.id] ?? 'apps-outline'}
            info={row.state === 'lock' ? <Ionicons name="lock-closed-outline" size={16} color={colors.textTertiary} /> : undefined}
          />
        </TouchableOpacity>
      ))}
      <Text style={{ color: colors.textTertiary, fontSize: 13, lineHeight: 18 }}>{t('profile.yourPlan.note')}</Text>
    </SectionCard>
  );
};
