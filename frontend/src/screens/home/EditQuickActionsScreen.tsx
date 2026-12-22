/**
 * Edit quick actions (Mariia, 9 Oct, like Apple Health "Edit List"; mockup
 * `docs/mockups/quick-actions-edit.png`). Two parts:
 *   On the + menu — the user's actions in their order: remove on the left, drag
 *                   handle on the right; VoiceOver gets Move up / Move down.
 *   Sections      — every action, grouped (Fridge, Food and kcal, Recipes,
 *                   Shopping, Family, Holo) with the Holo chat topic icons; tap adds
 *                   or takes off. Up to `MAX_QUICK_ACTIONS`.
 * Saved on the device (guide store). Rows reuse the Edit Home look.
 * Route param `menu` (10 Oct): 'fridge' edits the fridge page's own list and
 * offers only its product actions; default 'home'.
 */

import React, { useCallback } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { NestableDraggableFlatList, NestableScrollContainer, ScaleDecorator, type RenderItemParams } from 'react-native-draggable-flatlist';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { QUICK_ACTION_ICONS } from '@/components/holo/QuickActionsFab';
import { useTheme } from '@/hooks/useTheme';
import { holoToast } from '@/store/useHoloToastStore';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { MAX_QUICK_ACTIONS, quickSectionsFor, type QuickActionKey, type QuickMenu, type QuickSectionKey } from '@/guide/navigate';
import { pinnedQuickActions, useGuideStore } from '@/guide/store';
import { TOPIC_ICON } from '@/holo/topics';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Section icons from the Holo chat topic cards; Holo itself is the hologram. */
const SECTION_ICONS: Record<Exclude<QuickSectionKey, 'holo'>, IconName> = {
  fridge: TOPIC_ICON.fridge as IconName,
  food: TOPIC_ICON.dieting as IconName,
  recipes: 'restaurant-outline',
  shopping: TOPIC_ICON.shopping as IconName,
  family: 'people-outline',
};

export const EditQuickActionsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const menu: QuickMenu = route.params?.menu === 'fridge' ? 'fridge' : 'home';
  const sections = quickSectionsFor(menu);
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const quickPinned = useGuideStore((s) => s.quickPinned);
  const fridgeQuickPinned = useGuideStore((s) => s.fridgeQuickPinned);
  const pinned = pinnedQuickActions({ quickPinned, fridgeQuickPinned }, menu);

  // Store actions are stable; these bind them to this menu.
  const toggleQuickAction = useCallback((key: QuickActionKey) => useGuideStore.getState().toggleQuickAction(key, menu), [menu]);
  const setQuickOrder = useCallback((keys: QuickActionKey[]) => useGuideStore.getState().setQuickOrder(keys, menu), [menu]);
  const moveQuickAction = useCallback((key: QuickActionKey, delta: -1 | 1) => useGuideStore.getState().moveQuickAction(key, delta, menu), [menu]);

  const rowSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';

  const toggle = useCallback(
    (key: QuickActionKey) => {
      if (!toggleQuickAction(key)) holoToast.info(t('quick.full', { max: MAX_QUICK_ACTIONS }));
    },
    [t, toggleQuickAction],
  );

  const renderPinnedRow = useCallback(
    ({ item, drag, isActive, getIndex }: RenderItemParams<QuickActionKey>) => {
      const index = getIndex() ?? 0;
      const name = t(`quick.${item}`);
      return (
        <ScaleDecorator>
          <View
            style={[styles.row, isActive && styles.rowActive]}
            accessible
            accessibilityLabel={name}
            accessibilityActions={[
              { name: 'moveUp', label: t('widgets.move_up') },
              { name: 'moveDown', label: t('widgets.move_down') },
              { name: 'remove', label: t('quick.remove_a11y', { name }) },
            ]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'moveUp' && index > 0) moveQuickAction(item, -1);
              else if (e.nativeEvent.actionName === 'moveDown' && index < pinned.length - 1) moveQuickAction(item, 1);
              else if (e.nativeEvent.actionName === 'remove') toggleQuickAction(item);
            }}
            testID={`edit-quick-pinned-${item}`}
          >
            <TouchableOpacity
              onPress={() => toggleQuickAction(item)}
              accessibilityRole="button"
              accessibilityLabel={t('quick.remove_a11y', { name })}
              style={styles.leading}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              testID={`edit-quick-remove-${item}`}
            >
              <Ionicons name="remove-circle-outline" size={22} color={colors.critical} />
            </TouchableOpacity>
            <View style={[styles.icon, { backgroundColor: rowSurface }]}>
              <Ionicons name={QUICK_ACTION_ICONS[item]} size={18} color={colors.deepTurquoise} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                {name}
              </Text>
            </View>
            <TouchableOpacity
              onLongPress={drag}
              delayLongPress={120}
              disabled={isActive}
              accessibilityRole="button"
              accessibilityLabel={t('widgets.drag')}
              style={styles.handle}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="reorder-three-outline" size={24} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>
        </ScaleDecorator>
      );
    },
    [colors, moveQuickAction, pinned.length, rowSurface, t, toggleQuickAction],
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
            <Ionicons name="chevron-back" size={28} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{t(menu === 'fridge' ? 'quick.edit_title_fridge' : 'quick.edit_title')}</Text>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" testID="edit-quick-done">
            <Text style={[styles.done, { color: colors.deepTurquoise }]}>{t('widgets.done')}</Text>
          </TouchableOpacity>
        </View>

        <NestableScrollContainer contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('quick.on_menu')}</Text>
            <Text style={[styles.counter, { color: colors.textTertiary }]} testID="edit-quick-counter">
              {t('quick.counter', { n: pinned.length, max: MAX_QUICK_ACTIONS })}
            </Text>
          </View>
          <Card style={styles.listCard} padding={0}>
            {pinned.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textTertiary }]}>{t('quick.none')}</Text>
            ) : (
              <NestableDraggableFlatList
                data={pinned}
                keyExtractor={(k) => k}
                renderItem={renderPinnedRow}
                onDragEnd={({ data }) => setQuickOrder(data)}
                ItemSeparatorComponent={() => <View style={styles.rowDivider} />}
              />
            )}
          </Card>
          <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('quick.drag_hint')}</Text>

          {sections.map((section) => (
            <View key={section.key} testID={`edit-quick-section-${section.key}`}>
              <View style={styles.groupHead}>
                {section.key === 'holo' ? (
                  <View style={styles.groupIcon}>
                    <HoloHologram size={24} intensity={0.8} interactive={false} animationState="idle" />
                  </View>
                ) : (
                  <Ionicons name={SECTION_ICONS[section.key]} size={22} color={colors.deepTurquoise} style={styles.groupIcon} />
                )}
                <Text style={[styles.groupTitle, { color: colors.text }]}>{t(`quick.sections.${section.key}`)}</Text>
              </View>
              <Card style={styles.listCard} padding={0}>
                {section.actions.map((key, i) => {
                  const on = pinned.includes(key);
                  const name = t(`quick.${key}`);
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => toggle(key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={on ? t('quick.remove_a11y', { name }) : t('quick.add_a11y', { name })}
                      style={[styles.row, i < section.actions.length - 1 && styles.rowDivider]}
                      activeOpacity={0.7}
                      testID={`edit-quick-${key}`}
                    >
                      <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={colors.deepTurquoise} style={styles.leading} />
                      <View style={styles.rowText}>
                        <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                          {name}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </Card>
            </View>
          ))}
        </NestableScrollContainer>
      </SafeAreaView>
    </ScreenBackground>
  );
};

// Header, cards, rows and dividers are Edit Home's (`EditHomeScreen` styles), so both editors read the same.
const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layoutTokens.screenPaddingLarge,
    paddingVertical: spacing.md,
  },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...textStyles.h3, flex: 1, fontWeight: '600', textAlign: 'center' },
  done: { ...textStyles.body, fontWeight: '600' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing['3xl'] },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  sectionTitle: { ...textStyles.body, fontSize: 15, fontWeight: '600', lineHeight: 20, marginBottom: spacing.sm, marginTop: spacing.base },
  counter: { ...textStyles.caption },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingVertical: spacing.md, minHeight: 56 },
  rowActive: { opacity: 0.9 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  leading: { marginRight: spacing.md },
  handle: { marginLeft: spacing.sm },
  icon: { width: 32, height: 32, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { ...textStyles.body, fontWeight: '600' },
  hint: { ...textStyles.caption, marginTop: spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xl, marginBottom: spacing.sm },
  groupIcon: { marginRight: spacing.sm },
  groupTitle: { ...textStyles.h3, fontWeight: '700' },
  emptyText: { ...textStyles.body, padding: spacing.base },
});
