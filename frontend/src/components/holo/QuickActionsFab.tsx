/**
 * The "+" button bottom-right above the tab bar (S14, Part C2, reference
 * `home-quick-actions.jpg`). Opens a column of the quick actions the user
 * chose in Edit quick actions (up to six, in their order); each is a label
 * pill plus a round icon. Tapping an action navigates to that flow — the flow
 * itself confirms any change. `menu` picks which list: Home's, or the fridge
 * page's own product actions (10 Oct); Edit opens the editor for that menu.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useHiddenByScroll, type HideOnScrollController } from '@/hooks/useHideOnScroll';
import { borderRadius, spacing, textStyles } from '@/theme';
import { runQuickAction, type QuickActionKey, type QuickMenu } from '@/guide/navigate';
import { pinnedQuickActions, useGuideStore } from '@/guide/store';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { TourAnchor } from '@/features/tour/TourAnchor';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const QUICK_ACTION_ICONS: Record<QuickActionKey, IconName> = {
  photo_meal: 'camera-outline',
  log_meal: 'restaurant-outline',
  add_product: 'add-outline',
  scan_barcode: 'barcode-outline',
  add_to_list: 'cart-outline',
  ask_holo: 'chatbubble-ellipses-outline',
  open_fridge: 'snow-outline',
  expiring_soon: 'time-outline',
  scan_receipt: 'receipt-outline',
  scan_multi: 'scan-outline',
  search_fridge: 'search-outline',
  kcal_today: 'flame-outline',
  kcal_goal: 'flag-outline',
  find_recipe: 'search-outline',
  cook_expiring: 'hourglass-outline',
  create_recipe: 'sparkles-outline',
  import_recipe: 'link-outline',
  my_recipes: 'bookmark-outline',
  meal_plan_week: 'calendar-outline',
  open_shopping: 'list-outline',
  talk_holo: 'mic-outline',
  chat_history: 'chatbubbles-outline',
  scan_product: 'aperture-outline',
  voice_add: 'mic-circle-outline',
  open_freezer: 'cube-outline',
  open_pantry: 'file-tray-stacked-outline',
  recently_deleted: 'trash-outline',
  family_mode: 'people-outline',
  update_inventory: 'remove-circle-outline',
};

export interface QuickActionsFabProps {
  /** Distance from the bottom edge; the tab bar height plus a gap. */
  bottom: number;
  /** Which list to show and edit; Home's unless told otherwise. */
  menu?: QuickMenu;
  /** Hide some actions on pages where they make no sense. */
  exclude?: QuickActionKey[];
  /** Steps aside while the page scrolls down; see `useHideOnScroll`. */
  scrollHide?: HideOnScrollController;
  testID?: string;
}

const FAB = 56;
export const QUICK_ACTIONS_FAB_SIZE = FAB;
const ICON = 48;

export const QuickActionsFab: React.FC<QuickActionsFabProps> = ({ bottom, menu = 'home', exclude = [], scrollHide, testID = 'quick-actions' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isDark = colors.scheme !== 'light';
  const navigation = useNavigation<any>();
  const quickPinned = useGuideStore((s) => s.quickPinned);
  const fridgeQuickPinned = useGuideStore((s) => s.fridgeQuickPinned);
  const count = useGuideStore((s) => s.countQuickAction);
  const [open, setOpen] = useState(false);
  // The menu is a Modal, which sits above every screen: a widget link or a
  // notification that opens another screen would otherwise land under it.
  const isFocused = useSafeIsFocused();
  useEffect(() => {
    if (!isFocused) setOpen(false);
  }, [isFocused]);

  const hidden = useHiddenByScroll(scrollHide);
  const reduceMotion = useReduceMotion();
  const hide = useRef(new Animated.Value(0)).current;
  const shownHidden = useRef(hidden);
  useEffect(() => {
    if (shownHidden.current === hidden) return;
    shownHidden.current = hidden;
    const animation = Animated.timing(hide, {
      toValue: hidden ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [hidden, hide]);
  const slide = useMemo(
    () => ({
      opacity: hide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
      // Reduce Motion: fade only, no travel.
      transform: [{ translateY: reduceMotion ? 0 : hide.interpolate({ inputRange: [0, 1], outputRange: [0, FAB + spacing.lg] }) }],
    }),
    [hide, reduceMotion],
  );

  const actions = useMemo(
    () => pinnedQuickActions({ quickPinned, fridgeQuickPinned }, menu).filter((k) => !exclude.includes(k)),
    [quickPinned, fridgeQuickPinned, menu, exclude],
  );

  const edit = useCallback(() => {
    setOpen(false);
    navigation.navigate('EditQuickActions', { menu });
  }, [menu, navigation]);

  const run = useCallback(
    (key: QuickActionKey) => {
      setOpen(false);
      count(key);
      runQuickAction(key, navigation, normalizePlanId(useSubscriptionStore.getState().planId));
    },
    [count, navigation],
  );

  return (
    <>
      <Animated.View
        pointerEvents={hidden ? 'none' : 'box-none'}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        style={[styles.fabSlot, { bottom }, slide]}
        testID={`${testID}-slot`}
      >
        <TouchableOpacity
          onPress={() => setOpen(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('quick.open_a11y')}
          // Polish board B1 (17 Nov): the glass "+" with a turquoise glow, as on Fridge.
          style={[styles.fabButton, isDark ? styles.fabGlass : { backgroundColor: colors.deepTurquoise }]}
          testID={testID}
        >
          <Ionicons name="add" size={28} color={isDark ? '#F4F2EC' : colors.luxuryBlack} />
          {menu === 'home' ? <TourAnchor id="home.quickAdd" /> : menu === 'fridge' ? <TourAnchor id="inventory.quickAdd" /> : null}
        </TouchableOpacity>
      </Animated.View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('quick.close_a11y')} testID={`${testID}-backdrop`}>
          <View style={[styles.menu, { bottom: bottom + FAB + spacing.md }]}>
            <Text style={[styles.heading, { color: isDark ? '#5ED6CB' : colors.deepTurquoise }]}>{t('quick.title').toUpperCase()}</Text>
            <TouchableOpacity
              onPress={edit}
              accessibilityRole="button"
              accessibilityLabel={t('quick.edit_a11y')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={[styles.edit, { borderColor: colors.deepTurquoise }]}
              testID={`${testID}-edit`}
            >
              <Text style={[styles.editText, { color: colors.deepTurquoise }]}>{t('quick.edit')}</Text>
            </TouchableOpacity>
            {actions.map((key) => (
              <TouchableOpacity key={key} onPress={() => run(key)} activeOpacity={0.85} accessibilityRole="button" style={styles.item} testID={`${testID}-${key}`}>
                <View style={[styles.label, { backgroundColor: isDark ? '#1A1D1C' : colors.surface, borderColor: isDark ? '#2A2D2C' : colors.cardBorder }]}>
                  <Text style={[styles.labelText, { color: colors.text }]}>{t(`quick.${key}`)}</Text>
                </View>
                <View style={[styles.icon, { backgroundColor: isDark ? '#102423' : colors.card, borderColor: isDark ? 'rgba(46,196,182,0.5)' : colors.deepTurquoise }]}>
                  <Ionicons name={QUICK_ACTION_ICONS[key]} size={20} color={isDark ? '#F4F2EC' : colors.deepTurquoise} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            onPress={() => setOpen(false)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t('quick.close_a11y')}
            style={[styles.fab, { bottom, backgroundColor: isDark ? '#2EC4B6' : colors.deepTurquoise }]}
            testID={`${testID}-close`}
          >
            <Ionicons name="close" size={26} color={isDark ? '#062523' : colors.luxuryBlack} />
          </TouchableOpacity>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  fab: { position: 'absolute', right: spacing.lg, width: FAB, height: FAB, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  // The same box as `fab`, split so the slot can move while the button keeps its press feedback.
  fabSlot: { position: 'absolute', right: spacing.lg },
  fabButton: { width: FAB, height: FAB, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  fabGlass: { backgroundColor: 'rgba(46,196,182,0.22)', borderWidth: 1, borderColor: 'rgba(46,196,182,0.5)', shadowColor: '#2EC4B6', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  menu: { position: 'absolute', right: spacing.lg, alignItems: 'flex-end' },
  heading: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm, marginRight: spacing.xs },
  // Small outline pill under the title (Mariia, 9 Oct: smaller, below "Quick actions").
  edit: { borderRadius: borderRadius.round, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.sm, paddingVertical: 2, marginBottom: spacing.md, marginRight: spacing.xs },
  editText: { ...textStyles.micro, fontWeight: '600' },
  item: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  label: { borderRadius: 999, borderWidth: 1, paddingVertical: spacing.sm, paddingHorizontal: spacing.base, marginRight: spacing.md },
  labelText: { ...textStyles.body, fontWeight: '500' },
  icon: { width: ICON, height: ICON, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: (FAB - ICON) / 2 },
});
