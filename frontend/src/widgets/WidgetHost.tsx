/**
 * Renders the user's widget layout in a two-column grid: a small widget takes
 * one cell, a large one a full row (B5.2). Widgets above the current tier are
 * rendered locked — never dropped, never a crash (A4 edge cases). Loads the
 * layout on mount and whenever the tab regains focus; tab screens never
 * unmount, so nothing here runs while Home is off-screen.
 *
 * S15: when the guide v2 is on, every widget gets its Holo trigger — the
 * widget's own cards from the guide store (the screen loads the store; this
 * only reads it) and whether one of them is unseen.
 */

import { HOME_GAP } from '@/theme/spacing';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useTheme } from '@/hooks/useTheme';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { isFeatureEnabled } from '@/services/featureFlags';
import { hasUnseenCards, hasUnseenWidget, localDay, selectWidgetCards, useGuideStore } from '@/guide/store';
import { MAX_CARDS_PER_WIDGET, type GuideWidget } from '@/guide/rules';
import { expiringSoonCard, rescueCard } from '@/guide/expiringSoon';
import { rescueItems } from '@/rescue/mission';
import { useInventoryStore } from '@/store/useInventoryStore';
import { reservedIds, useHolidayTableStore } from '@/season/holidayTable';
import { TrainingHomeCard } from '@/components/trainings/TrainingHomeCard';
import { useActivePlan } from '@/trainings/plans';
import { TourAnchor } from '@/features/tour/TourAnchor';
import type { WidgetFrameProps } from './WidgetFrame';
import { spacing, textStyles } from '@/theme';
import { editRows, gridRows, isLocked, onHome } from './layout';
import { WIDGET_ACTIONS } from './links';
import { useCalmHiddenKeys } from './calmHome';
import { WIDGETS, visibleWidgetKeys, type Tier, type UserWidget, type WidgetKey } from './registry';
import { useWidgetLayoutStore } from './useWidgetLayoutStore';
import { ActivityWidget } from './widgets/ActivityWidget';
import { AnalyticsWidget } from './widgets/AnalyticsWidget';
import { shouldRefreshOnFocus } from '@/utils/focusRefresh';
import { EXPIRING_WINDOW_DAYS, FridgeWidget, expiringWithin } from './widgets/FridgeWidget';
import { KcalWidget } from './widgets/KcalWidget';
import { MealPlanWidget } from './widgets/MealPlanWidget';
import { RecipesWidget } from './widgets/RecipesWidget';
import { ShoppingWidget } from './widgets/ShoppingWidget';
import { CoachMealsWidget, CoachProgressWidget, CoachWorkoutWidget } from './widgets/CoachWidgets';
import { UseSoonWidget } from './widgets/UseSoonWidget';
import { MyCoachWidget } from './widgets/MyCoachWidget';

type WidgetComponent = React.FC<{ size: UserWidget['size']; locked?: boolean; onSeePlans?: () => void; holo?: WidgetFrameProps['holo'] }>;

const COMPONENTS: Partial<Record<WidgetKey, WidgetComponent>> = {
  fridge: FridgeWidget,
  shopping: ShoppingWidget,
  kcal: KcalWidget,
  activity: ActivityWidget,
  recipes: RecipesWidget,
  meal_plan: MealPlanWidget,
  analytics: AnalyticsWidget,
  coach_workout: CoachWorkoutWidget,
  coach_meals: CoachMealsWidget,
  coach_progress: CoachProgressWidget,
  my_coach: MyCoachWidget,
  use_soon: UseSoonWidget,
};

/** Home v3 blocks the screen renders itself and hands in through `blocks`. */
const SCREEN_BLOCKS: readonly WidgetKey[] = ['academy', 'today', 'coach'];

/** Widgets that have guide cards; the rest never show a trigger. */
const GUIDE_WIDGETS: Partial<Record<WidgetKey, GuideWidget>> = {
  fridge: 'fridge',
  kcal: 'kcal',
  activity: 'activity',
  shopping: 'shopping',
  recipes: 'recipes',
  meal_plan: 'meal_plan',
};

export interface WidgetHostProps {
  /** Shown above the grid; opens Edit Home. Omit to hide. */
  showEditLink?: boolean;
  /** The polish mockups (17 Nov 2026): "5 of 10 on your Home · Edit" closes the grid instead of a link above it. */
  editFooter?: boolean;
  /** Home v3 blocks (Academy, Today with Holo, Coach), each a full row in the layout's place. Null: nothing to show now, no row. */
  blocks?: Partial<Record<WidgetKey, React.ReactNode>>;
}

export const WidgetHost: React.FC<WidgetHostProps> = ({ showEditLink = true, blocks, editFooter = false }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const layout = useWidgetLayoutStore((s) => s.layout);
  const serverTier = useWidgetLayoutStore((s) => s.serverTier);
  const load = useWidgetLayoutStore((s) => s.load);
  const planId = useSubscriptionStore((s) => s.planId);
  const tier: Tier = serverTier ?? normalizePlanId(planId);
  const guideOn = isFeatureEnabled('holo_guide') && isFeatureEnabled('holo_guide_v2');
  const guide = useGuideStore(
    useShallow((s) => ({
      cards: s.cards,
      seen: s.seen,
      enabled: s.enabled,
      openedOn: s.openedOn,
      markOpened: s.markOpened,
    })),
  );

  useEffect(() => {
    // A successful load replaces `layout` with a fresh array (every widget
    // re-renders), so returning to Home inside the focus window skips it.
    if (isFocused && shouldRefreshOnFocus('widget-layout')) load().catch(() => {});
  }, [isFocused, load]);

  const seePlans = useCallback((key: WidgetKey, required: Tier) => WIDGET_ACTIONS.seePlans(navigation, required, key), [navigation]);

  // The Fridge Holo says what is about to expire (device-built card) and opens by itself once a day while something is.
  const allItems = useInventoryStore((s) => s.items);
  // 25 Nov 2026: products set aside for the holiday table stay out of everyday rescue suggestions.
  const holiday = useHolidayTableStore();
  const items = useMemo(() => {
    const keep = reservedIds(holiday);
    return keep.size ? allItems.filter((i) => !keep.has(i.id)) : allItems;
  }, [allItems, holiday]);
  // `isFocused` re-dates the card when Home comes back on a new day.
  // Anything ending within two days turns it into the Rescue mission card.
  const expiringCard = useMemo(
    () => (guideOn && guide.enabled ? (rescueCard(rescueItems(items)) ?? expiringSoonCard(expiringWithin(items, EXPIRING_WINDOW_DAYS))) : null),
    [guideOn, guide.enabled, isFocused, items],
  );
  const markOpened = guide.markOpened;
  const onFridgeOpen = useCallback(() => markOpened('fridge'), [markOpened]);
  const fridgeCards = [...(expiringCard ? [expiringCard] : []), ...selectWidgetCards(guide, 'home', 'fridge')].slice(0, MAX_CARDS_PER_WIDGET);
  const fridgeHolo: WidgetFrameProps['holo'] = {
    cards: fridgeCards,
    hasNew: hasUnseenCards(guide, fridgeCards),
    autoOpen: isFocused && !!expiringCard && guide.openedOn.fridge !== localDay(),
    onOpen: onFridgeOpen,
    tourAnchorId: 'home.widgetHolo',
  };

  // Edit Home is pushed over this screen and writes the store on every move,
  // and this host stays mounted underneath. Rebuilding the grid for each move
  // (new rows, remounted widgets with their images and loads) made the Edit
  // screen stutter, for a page nobody could see. The grid follows the store
  // only while this screen is focused, so the edits land once, on return.
  const [shownLayout, setShownLayout] = useState(layout);
  useEffect(() => {
    if (isFocused) setShownLayout(layout);
  }, [isFocused, layout]);

  const calmHidden = useCalmHiddenKeys();
  const hasPlan = useActivePlan((st) => !!st.plan);
  const isBlock = (key: WidgetKey) => SCREEN_BLOCKS.includes(key);
  // Counted like the Edit Home list (Recipes · Shopping is one row), so "8 of 10" matches the sheet.
  const editRowList = editRows(isFocused ? layout : shownLayout);
  const editCount = { on: editRowList.filter((r) => r.on).length, of: editRowList.length };
  const placed = onHome(isFocused ? layout : shownLayout).filter((w) => (isBlock(w.widget_key) ? blocks?.[w.widget_key] != null : COMPONENTS[w.widget_key]));
  const visible = placed.filter((w) => !calmHidden.has(w.widget_key));
  const rows = gridRows(visible);
  // On Free, Kcal and Meal plan are never shown (hidden here or switched off), so the row stands for them even after Reset.
  const showMore = calmHidden.size > 0 && placed.length > 0;

  return (
    <View style={styles.container} testID="widget-host">
      {showEditLink ? (
        <TouchableOpacity
          onPress={() => navigation.navigate('EditHome')}
          accessibilityRole="button"
          style={styles.editRow}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          testID="widget-host-edit"
        >
          <Text style={[styles.editText, { color: colors.deepTurquoise }]}>{t('widgets.edit')}</Text>
          <TourAnchor id="home.editLink" />
        </TouchableOpacity>
      ) : null}
      {/* Rows keyed by position, cells by widget: a widget that changes place
          inside its row re-renders, not remounts. */}
      {rows.map((row, rowIndex) => (
        <React.Fragment key={rowIndex}>
        {/* Board A (17 Nov 2026): today's training sits under the first row while a plan runs. */}
        {rowIndex === 1 && hasPlan ? <View style={styles.rowGap}><TrainingHomeCard /></View> : null}
        <View style={[styles.row, rowIndex > 0 && styles.rowGap]}>
          {row.map((w, cellIndex) => {
            if (isBlock(w.widget_key)) {
              return (
                <View key={w.widget_key} style={styles.cell} testID={`home-block-${w.widget_key}`}>
                  {blocks?.[w.widget_key]}
                  {w.widget_key === 'academy' && blocks?.academy ? <TourAnchor id="home.academyCard" /> : null}
                </View>
              );
            }
            const Component = COMPONENTS[w.widget_key]!;
            const locked = isLocked(w.widget_key, tier);
            const required = locked ? requiredTier(w.widget_key) : tier;
            const gw = GUIDE_WIDGETS[w.widget_key];
            let holo: WidgetFrameProps['holo'];
            if (guideOn && gw && w.widget_key === 'fridge') holo = fridgeHolo;
            else if (guideOn && gw) holo = { cards: selectWidgetCards(guide, 'home', gw), hasNew: hasUnseenWidget(guide, 'home', gw) };
            return (
              <View key={w.widget_key} style={[styles.cell, cellIndex > 0 && styles.cellGap]}>
                <Component size={w.size} locked={locked} onSeePlans={() => seePlans(w.widget_key, required)} holo={holo} />
                {w.widget_key === 'fridge' ? <TourAnchor id="home.fridgeWidget" /> : null}
                {w.widget_key === 'activity' ? <TourAnchor id="home.activityWidget" /> : null}
              </View>
            );
          })}
        </View>
        </React.Fragment>
      ))}
      {rows.length < 2 && hasPlan ? <View style={rows.length ? styles.rowGap : undefined}><TrainingHomeCard /></View> : null}
      {editFooter ? (
        <TouchableOpacity onPress={() => navigation.navigate('EditHome')} accessibilityRole="button" style={styles.footer} testID="widget-host-footer">
          <View style={styles.footerText}>
            <Text style={[styles.footerTitle, { color: colors.text }]}>{t('widgets.footer_count', { on: editCount.on, of: editCount.of })}</Text>
            <Text style={[styles.footerLine, { color: colors.textTertiary }]}>{t('widgets.footer_line')}</Text>
          </View>
          <View style={styles.footerBtn}>
            <Text style={[styles.footerBtnText, { color: colors.text }]}>{t('widgets.footer_edit')}</Text>
          </View>
          <TourAnchor id="home.editLink" />
        </TouchableOpacity>
      ) : null}
      {showMore ? (
        <TouchableOpacity
          onPress={() => WIDGET_ACTIONS.homeMore(navigation)}
          accessibilityRole="button"
          style={styles.moreRow}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          testID="widget-host-more"
        >
          <Text style={[styles.moreText, { color: colors.textSecondary }]}>{t('widgets.home_more')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

function requiredTier(key: WidgetKey): Tier {
  return WIDGETS[key].minTier;
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  editRow: { alignSelf: 'flex-end', marginBottom: spacing.sm },
  editText: { ...textStyles.action },
  row: { flexDirection: 'row', width: '100%' },
  rowGap: { marginTop: HOME_GAP },
  cell: { flex: 1 },
  cellGap: { marginLeft: HOME_GAP },
  moreRow: { alignSelf: 'center', marginTop: HOME_GAP },
  footer: {
    marginTop: HOME_GAP,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#2A2D2C',
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerText: { flex: 1 },
  footerTitle: { fontSize: 14, fontWeight: '500' },
  footerLine: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  footerBtn: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(255,255,255,0.06)', justifyContent: 'center' },
  footerBtnText: { fontSize: 13, fontWeight: '600' },
  moreText: { ...textStyles.caption },
});
