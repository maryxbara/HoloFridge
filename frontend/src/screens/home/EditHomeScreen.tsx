/**
 * Edit Home (Home v3, handoff/home-v3 board 1): a sheet over Home with one
 * list. The rows on Home come first, in their order, with a drag handle and a
 * switch; the rows switched off wait under them. Recipes and Shopping are one
 * row. Drag to reorder, switch off to hide, Reset brings back the default.
 * Screen readers get "Move up" / "Move down" on every row instead of the drag.
 * Every change is applied optimistically through the layout store, which PUTs
 * `/api/widgets` and rolls back a refused change. Done just closes.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import type { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { NestableDraggableFlatList, NestableScrollContainer, ScaleDecorator, type RenderItemParams } from 'react-native-draggable-flatlist';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { holoAlert } from '@/store/useHoloPromptStore';
import { borderRadius, spacing, textStyles } from '@/theme';
import { editRows, type EditRow } from '@/widgets/layout';
import { WIDGET_ACTIONS } from '@/widgets/links';
import type { Tier, WidgetKey } from '@/widgets/registry';
import { useWidgetLayoutStore } from '@/widgets/useWidgetLayoutStore';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';
import { HOME_CARDS, useHomeCards } from '@/home/homeCards';

/** A quiet line by the row's name. */
const META: Partial<Record<WidgetKey, string>> = {
  fridge: 'widgets.meta.fridge',
  academy: 'widgets.meta.academy',
  coach: 'widgets.meta.coach',
  my_coach: 'widgets.meta.coach',
  meal_plan: 'widgets.tier.premium',
};

export const EditHomeScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<GestureScrollView>(null);

  const layout = useWidgetLayoutStore((s) => s.layout);
  const lastRefusal = useWidgetLayoutStore((s) => s.lastRefusal);
  const clearRefusal = useWidgetLayoutStore((s) => s.clearRefusal);
  const { setRowOn, reorderRows, resetToDefault, load } = useWidgetLayoutStore.getState();
  const serverTier = useWidgetLayoutStore((s) => s.serverTier);
  const planId = useSubscriptionStore((s) => s.planId);
  const tier: Tier = serverTier ?? normalizePlanId(planId);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  // A refused save (widget above the tier) is explained once, then cleared.
  useEffect(() => {
    if (!lastRefusal) return;
    const tierName = t(`widgets.tier.${lastRefusal.requiredPlan}`);
    holoAlert(t('widgets.locked', { tier: tierName }), t('widgets.locked_body', { tier: tierName }), [
      { text: t('common.cancel'), style: 'cancel', onPress: clearRefusal },
      {
        text: t('widgets.see_plans'),
        onPress: () => {
          clearRefusal();
          WIDGET_ACTIONS.seePlans(navigation, lastRefusal.requiredPlan, lastRefusal.widget_key);
        },
      },
    ]);
  }, [lastRefusal, clearRefusal, navigation, t]);

  const hiddenCards = useHomeCards((s) => s.hidden);
  const rows = editRows(layout);
  const on = rows.filter((r) => r.on);
  const off = rows.filter((r) => !r.on);
  const close = () => navigation.goBack();

  const nameOf = useCallback((row: EditRow) => row.keys.map((k) => t(`widgets.names.${k}`)).join(' · '), [t]);

  const move = useCallback(
    (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= on.length) return;
      const next = [...on];
      [next[index], next[target]] = [next[target], next[index]];
      void reorderRows(next);
    },
    [on, reorderRows],
  );

  const rowBody = (row: EditRow, handle: React.ReactNode) => {
    const name = nameOf(row);
    const meta = META[row.id];
    return (
      <>
        {handle}
        <View style={styles.rowText}>
          <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
            {name}
          </Text>
          {meta ? (
            <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
              {t(meta)}
            </Text>
          ) : null}
        </View>
        <Switch
          value={row.on}
          onValueChange={(v) => void setRowOn(row.keys, v)}
          trackColor={{ false: colors.cardBorder, true: colors.deepTurquoise }}
          thumbColor={isLight ? '#f4f3f4' : '#666'}
          accessibilityLabel={name}
          testID={`edit-home-switch-${row.id}`}
        />
      </>
    );
  };

  const renderOnRow = ({ item, drag, isActive, getIndex }: RenderItemParams<EditRow>) => {
    const index = getIndex() ?? 0;
    return (
      <ScaleDecorator>
        <View
          style={[styles.row, isActive && styles.rowActive]}
          accessible
          accessibilityLabel={nameOf(item)}
          accessibilityActions={[
            { name: 'moveUp', label: t('widgets.move_up') },
            { name: 'moveDown', label: t('widgets.move_down') },
          ]}
          onAccessibilityAction={(e) => move(index, e.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
          testID={`edit-home-row-${item.id}`}
        >
          {rowBody(
            item,
            <TouchableOpacity onLongPress={drag} delayLongPress={120} disabled={isActive} accessibilityLabel={t('widgets.drag')} style={styles.handle} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="reorder-three-outline" size={22} color={colors.textTertiary} />
            </TouchableOpacity>,
          )}
          {index === 0 ? <TourAnchor id="editHome.firstRow" /> : null}
        </View>
      </ScaleDecorator>
    );
  };

  return (
    <View style={styles.backdrop}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={close} accessibilityLabel={t('widgets.done')} />
      <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder, paddingBottom: insets.bottom + spacing.base }]} testID="edit-home-sheet">
        <View style={[styles.grab, { backgroundColor: colors.textTertiary }]} />
        <TourScrollHost pageId="editHome" scrollRef={scrollRef} />
        <NestableScrollContainer ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('widgets.edit').toUpperCase()}</Text>
              <Text style={[styles.title, { color: colors.text }]}>{t('widgets.sheet_title')}</Text>
            </View>
            <TouchableOpacity onPress={() => { useHomeCards.getState().reset(); void resetToDefault(); }} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="edit-home-reset">
              <Text style={[styles.reset, { color: colors.deepTurquoise }]}>{t('widgets.reset')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.section, { color: colors.textTertiary }]}>{t('widgets.top_cards').toUpperCase()}</Text>
          <Card style={[styles.listCard, styles.topCards]} padding={0}>
            {HOME_CARDS.map((c, i) => {
              const name = t(c.label);
              const cardIsOn = !hiddenCards.includes(c.key);
              return (
                <View key={c.key} style={[styles.row, i > 0 && styles.rowDividerTop]} testID={`edit-home-card-${c.key}`}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                      {name}
                    </Text>
                  </View>
                  <Switch
                    value={cardIsOn}
                    onValueChange={(v) => useHomeCards.getState().setOn(c.key, v)}
                    trackColor={{ false: colors.cardBorder, true: colors.deepTurquoise }}
                    thumbColor={isLight ? '#f4f3f4' : '#666'}
                    accessibilityLabel={name}
                    testID={`edit-home-card-switch-${c.key}`}
                  />
                </View>
              );
            })}
          </Card>
          <Text style={[styles.section, { color: colors.textTertiary }]}>{t('widgets.widgets_section').toUpperCase()}</Text>
          <Card style={styles.listCard} padding={0}>
            <NestableDraggableFlatList
              data={on}
              keyExtractor={(r) => r.id}
              renderItem={renderOnRow}
              onDragEnd={({ data }) => void reorderRows(data)}
              ItemSeparatorComponent={() => <View style={styles.rowDivider} />}
            />
            {off.map((row, i) => (
              <View key={row.id} style={[styles.row, (i > 0 || on.length > 0) && styles.rowDividerTop]} testID={`edit-home-row-${row.id}`}>
                {rowBody(
                  row,
                  <View style={styles.handle}>
                    <Ionicons name="reorder-three-outline" size={22} color={colors.textTertiary} />
                  </View>,
                )}
                {i === 0 ? <TourAnchor id="editHome.more" /> : null}
              </View>
            ))}
          </Card>
          <Button title={t('widgets.done')} onPress={close} style={styles.done} />
          <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('widgets.sheet_hint')}</Text>
        </NestableScrollContainer>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // Same backdrop and sheet as the streak sheet.
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    maxHeight: '85%',
  },
  grab: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: spacing.base },
  headerText: { flex: 1 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h3, fontWeight: '600', marginTop: spacing.xs },
  reset: { ...textStyles.action },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  topCards: { marginBottom: spacing.lg },
  section: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm, marginLeft: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingVertical: spacing.sm, minHeight: 52 },
  rowActive: { opacity: 0.9 },
  // Mirrored from ItemDetailScreen `detailRow` — keep in sync
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowDividerTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128, 128, 128, 0.1)' },
  handle: { marginRight: spacing.md },
  // 18 Nov 2026: the hint sits under the name at one size, never shrunk to fit beside it.
  rowText: { flex: 1, minWidth: 0, marginRight: spacing.sm },
  rowName: { ...textStyles.body, fontWeight: '600', flexShrink: 1 },
  rowMeta: { fontSize: 13, lineHeight: 17, marginTop: 2 },
  done: { marginTop: spacing.lg },
  hint: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.md },
});
