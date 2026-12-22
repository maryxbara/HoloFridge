/**
 * Notifications Screen
 * Lux notification center with glass cards, time grouping, and navigation.
 */

import React, { useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { colors as tokens } from '@/theme/colors';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { Card } from '@/components/ui/Card';
import { HoloHologram } from '@/components/holo/HoloHologram';
import {
  useNotificationStore,
  canRestoreShoppingItems,
  type AppNotification,
} from '@/store/useNotificationStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
const TYPE_ICONS: Record<string, { name: string; color: string }> = {
  expiry_warning: { name: 'alert-circle-outline', color: '#F5C156' },
  expiry_today: { name: 'flame-outline', color: '#FF6B6B' },
  achievement_unlocked: { name: 'trophy-outline', color: '#FFD700' },
  recipe_suggestion: { name: 'restaurant-outline', color: '#32C0B5' },
  shopping_reminder: { name: 'cart-outline', color: '#7EB7BF' },
  streak_milestone: { name: 'flame-outline', color: '#FF9F43' },
  holo_tip: { name: 'chatbubble-ellipses-outline', color: '#A6F5E8' },
  social_activity: { name: 'people-outline', color: '#7B61FF' },
  weekly_summary: { name: 'stats-chart-outline', color: '#89D3FF' },
  family_inventory_deleted: { name: 'trash-outline', color: '#FF6B6B' },
  family_shopping_deleted: { name: 'cart-outline', color: '#FF6B6B' },
};

/** The two icons the Home card uses for an offer, so a plan looks the same in both places. */
const PLAN_ICONS = { training: 'barbell-outline', meal: 'restaurant-outline' } as const;

/**
 * A plan offered by a trainer picks its icon from the plan's own type, exactly as
 * TrainerPlanCard does, in the turquoise the card draws it in.
 */
function iconFor(notification: AppNotification): { name: string; color: string } {
  if (notification.type === 'trainer_plan') {
    const planType = (notification.data as { planType?: string } | null)?.planType;
    return {
      name: planType === 'meal' ? PLAN_ICONS.meal : PLAN_ICONS.training,
      color: tokens.primary.deepTurquoise,
    };
  }
  if (notification.type === 'trainer_message') {
    const cardType = (notification.data as { cardType?: string } | null)?.cardType;
    const name =
      cardType === 'recipe' ? 'restaurant-outline' : cardType === 'meal_plan' ? 'calendar-outline' : 'chatbubble-ellipses-outline';
    return { name, color: tokens.primary.deepTurquoise };
  }
  return TYPE_ICONS[notification.type] ?? TYPE_ICONS.holo_tip;
}

function timeAgo(dateStr: string, t: (key: string, fallback: string) => string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('notifications.time.justNow', 'Just now');
  if (mins < 60) return t('notifications.time.minutesAgo', '{{m}}m ago').replace('{{m}}', String(mins));
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('notifications.time.hoursAgo', '{{h}}h ago').replace('{{h}}', String(hrs));
  const days = Math.floor(hrs / 24);
  if (days === 1) return t('notifications.time.yesterday', 'Yesterday');
  if (days < 7) return t('notifications.time.daysAgo', '{{d}}d ago').replace('{{d}}', String(days));
  return new Date(dateStr).toLocaleDateString();
}

type Section = { title: string; data: AppNotification[] };

function groupByTime(items: AppNotification[], t: (k: string, f: string) => string): Section[] {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;
  const weekStart = todayStart - 7 * 86400000;

  const groups: Record<string, AppNotification[]> = {
    today: [],
    yesterday: [],
    thisWeek: [],
    earlier: [],
  };

  for (const n of items) {
    const ts = new Date(n.created_at).getTime();
    if (ts >= todayStart) groups.today.push(n);
    else if (ts >= yesterdayStart) groups.yesterday.push(n);
    else if (ts >= weekStart) groups.thisWeek.push(n);
    else groups.earlier.push(n);
  }

  const sections: Section[] = [];
  if (groups.today.length) sections.push({ title: t('notifications.sections.today', 'Today'), data: groups.today });
  if (groups.yesterday.length) sections.push({ title: t('notifications.sections.yesterday', 'Yesterday'), data: groups.yesterday });
  if (groups.thisWeek.length) sections.push({ title: t('notifications.sections.thisWeek', 'This Week'), data: groups.thisWeek });
  if (groups.earlier.length) sections.push({ title: t('notifications.sections.earlier', 'Earlier'), data: groups.earlier });
  return sections;
}

export const NotificationsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  // Profile v2 (9 Oct): no floating scroll arrows on the Profile family of screens.
  const profileV2 = useProfileV2();
  const isLight = colors.scheme === 'light';

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<FlatList<any>>();

  const {
    notifications,
    unreadCount,
    isLoading,
    fetchNotifications,
    markRead,
    markAllRead,
    clearAll,
    restoreDeletedShoppingItems,
  } = useNotificationStore();

  const [restoringId, setRestoringId] = React.useState<string | null>(null);

  useEffect(() => {
    fetchNotifications();
  }, []);

  const onRefresh = useCallback(() => {
    useNotificationStore.setState({ lastFetchedAt: 0 });
    fetchNotifications();
  }, [fetchNotifications]);

  const sections = useMemo(() => groupByTime(notifications, t), [notifications, t]);

  const handlePress = useCallback(
    (n: AppNotification) => {
      if (!n.read) markRead(n.id);
      const data = n.data as Record<string, any>;
      if (n.type === 'achievement_unlocked' || n.type === 'streak_milestone') {
        (navigation as any).navigate('Profile');
      } else if (n.type === 'recipe_suggestion' && data.recipeId) {
        (navigation as any).navigate('RecipeDetail', { recipeId: data.recipeId });
      } else if ((n.type === 'expiry_warning' || n.type === 'expiry_today') && data.itemNames) {
        (navigation as any).navigate('RescueMission');
      } else if (n.type === 'trainer_plan' && data.pendingPlanId) {
        // Straight to the offer, the same place the push tap goes: the whole
        // notification is "there is a decision waiting", and the decision only
        // exists on that screen.
        (navigation as any).navigate('TrainerPlanDetail', { planId: data.pendingPlanId });
      } else if (n.type === 'trainer_message') {
        (navigation as any).navigate('TrainerThread');
      } else if (n.type === 'checkin') {
        useCheckinStore.getState().openSheet(typeof data.day === 'string' ? data.day : undefined);
      }
    },
    [markRead, navigation],
  );

  const handleRestore = useCallback(
    async (n: AppNotification) => {
      setRestoringId(n.id);
      const outcome = await restoreDeletedShoppingItems(n.id);
      setRestoringId(null);

      if (outcome === 'restored') {
        holoAlert(t('notifications.restore.done', 'Items are back on your shopping list'));
      } else if (outcome === 'alreadyRestored') {
        holoAlert(t('notifications.restore.already', 'These items were already restored'));
      } else {
        holoAlert(t('notifications.restore.failed', "Couldn't restore the items. Please try again."));
      }
    },
    [restoreDeletedShoppingItems, t],
  );

  const renderItem = useCallback(
    ({ item }: { item: AppNotification }) => {
      const iconCfg = iconFor(item);
      const showRestore = canRestoreShoppingItems(item);
      const isRestoring = restoringId === item.id;
      return (
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => handlePress(item)}
          style={[styles.row, { borderBottomColor: isLight ? 'rgba(0,0,0,0.06)' : '#1C1F1E' }]}
          testID={`notification-${item.id}`}
        >
          {/* I1 (17 Nov): unread is a small turquoise dot in the margin. */}
          <View style={[styles.unreadDot, { backgroundColor: item.read ? 'transparent' : '#2EC4B6' }]} />
          <View style={[styles.iconCircle, { backgroundColor: isLight ? '#EFECE5' : '#151918', borderColor: isLight ? 'rgba(0,0,0,0.06)' : '#1F2322' }]}>
            <Ionicons name={iconCfg.name as any} size={17} color={iconCfg.color} />
          </View>
          <View style={styles.cardBody}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={[styles.cardTime, { color: isLight ? colors.textSecondary : '#8E8B83' }]}>{timeAgo(item.created_at, t)}</Text>
            </View>
            <Text style={[styles.cardText, { color: isLight ? colors.textSecondary : '#C9C6BD' }]} numberOfLines={3}>
              {item.body}
            </Text>
            {showRestore && (
              <TouchableOpacity
                onPress={() => handleRestore(item)}
                disabled={isRestoring}
                activeOpacity={0.8}
                style={[
                  styles.restoreButton,
                  {
                    borderColor: isLight ? colors.deepTurquoise : 'rgba(255,255,255,0.12)',
                    backgroundColor: isLight ? 'transparent' : 'rgba(255,255,255,0.06)',
                    opacity: isRestoring ? 0.6 : 1,
                  },
                ]}
              >
                <Ionicons name="arrow-undo-outline" size={14} color={colors.deepTurquoise} />
                <Text style={[styles.restoreButtonText, { color: colors.deepTurquoise }]}>
                  {isRestoring
                    ? t('notifications.restore.restoring', 'Restoring…')
                    : t('notifications.restore.action', 'Restore')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      );
    },
    [handlePress, handleRestore, restoringId, isLight, colors, t],
  );

  const flatData = useMemo(() => {
    const result: (AppNotification | { __section: string })[] = [];
    for (const s of sections) {
      result.push({ __section: s.title } as any);
      result.push(...s.data);
    }
    return result;
  }, [sections]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} style={[styles.round, { borderColor: isLight ? 'rgba(0,0,0,0.08)' : '#262828' }]} testID="notifications-back">
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('notifications.title', 'Notifications')}
          </Text>
          <View style={styles.headerActions}>
            {unreadCount > 0 && (
              <TouchableOpacity onPress={markAllRead} style={styles.headerBtn} accessibilityLabel={t('notifications.markAllRead', 'Mark all read')} testID="notifications-read-all">
                <Ionicons name="checkmark-done-outline" size={20} color={isLight ? colors.deepTurquoise : '#8E8B83'} />
              </TouchableOpacity>
            )}
            {notifications.length > 0 && (
              <TouchableOpacity onPress={clearAll} style={styles.headerBtn} testID="notifications-clear">
                <Text style={[styles.clearText, { color: isLight ? colors.textSecondary : '#8E8B83' }]}>{t('notificationsV2.clear')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {notifications.length === 0 && !isLoading ? (
          <View style={styles.emptyContainer}>
            <HoloHologram size={100} intensity={0.6} animationState="idle" />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t('notifications.empty', 'No notifications')}
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              {t('notifications.emptySubtext', "We'll notify you about expiring items and suggestions.")}
            </Text>
          </View>
        ) : (
          <FlatList
            ref={scrollRef}
            data={flatData}
            keyExtractor={(item: any, idx) => item.id ?? `section-${idx}`}
            renderItem={({ item }: any) => {
              if (item.__section) {
                return (
                  <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
                    {item.__section}
                  </Text>
                );
              }
              return renderItem({ item });
            }}
            contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={colors.deepTurquoise} />}
            showsVerticalScrollIndicator={false}
            initialNumToRender={15}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== 'web'}
            {...scrollProps}
          />
        )}

        {!profileV2 && <ScrollArrows {...arrowProps} />}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  // I1 (17 Nov): round back, centred title, quiet Clear.
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    padding: 4,
  },
  clearText: {
    fontSize: 14,
    fontWeight: '500',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginTop: 20,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: {
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
    gap: 12,
    // iOS only: on Android the elevation shadow bleeds through the card's
    // translucent fill as a grey block instead of sitting behind it.
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
    }),
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 15,
    marginLeft: -4,
  },
  cardText: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  cardTime: {
    fontSize: 11,
  },
  restoreButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  restoreButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  emptySubtext: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    opacity: 0.7,
  },
});
