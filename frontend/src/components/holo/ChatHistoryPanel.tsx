/**
 * Chat history: the list of past conversations behind a chat's history icon.
 *
 * All three Holo chats open empty, so this is where their past conversations
 * live — what each one was about and when, newest first. Tapping a row loads it
 * back into the chat it came from; the pencil starts a fresh one.
 *
 * One component for all three because the list is the same list. What differs
 * is only which conversations it reads (`scope` + `scopeId`) and what opening a
 * row means, and those are the caller's: the main chat restores into its store,
 * a panel into its own state. The recipe and shopping histories are scoped to
 * the recipe or list on screen, so each shows chats about that subject alone.
 * A topic chat's history is scoped to its topic; the main history can group the
 * topic chats under their topics next to the general conversations.
 *
 * Deleting is per-conversation, and the row disappears only after the server
 * confirms it — a list that lies about what it removed is worse than one that
 * says it failed.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
  TextInput,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useTheme } from '@/hooks/useTheme';
import { useLanguageStore } from '@/store/useLanguageStore';
import { chatService, type ChatConversationSummary, type ChatScope } from '@/services/chatService';
import { groupConversationsByTopic, isChatTopic, topicHoloImage, topicTitleKey } from '@/holo/topics';
import { Card } from '@/components/ui/Card';
import { RoundButton } from '@/components/lux/kit';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { borderRadius, spacing, textStyles } from '@/theme';
import { chatV2Palette } from './chatV2/palette';
import { HoloDisc } from './chatV2/HoloDisc';
import { groupConversationsByDate, shortConversationTime } from './chatV2/historyDates';

/** How wide the swipe has to open before the delete button is fully revealed. */
const DELETE_ACTION_WIDTH = 88;

/**
 * "Wednesday at 2:13 PM" and friends, in the user's language.
 *
 * Built from Intl rather than translated strings so weekday and month names
 * come from the platform in all 15 locales instead of needing a table here.
 */
function formatConversationDate(
  iso: string,
  locale: string,
  todayLabel: string,
  yesterdayLabel: string
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const now = new Date();
  const daysApart = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);

  if (daysApart <= 0) return `${todayLabel} ${time}`;
  if (daysApart === 1) return `${yesterdayLabel} ${time}`;
  // Inside the last week a weekday alone is unambiguous and easier to place
  // than a date; past that it stops being useful and the date is clearer.
  if (daysApart < 7) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
    return `${weekday} ${time}`;
  }

  const showYear = date.getFullYear() !== now.getFullYear();
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(showYear ? { year: 'numeric' } : {}),
  }).format(date);
  return `${day} ${time}`;
}

interface ConversationRowProps {
  label: string;
  timestamp: string;
  busy: boolean;
  onOpen: () => void;
  onDelete: () => void;
}

const ConversationRow: React.FC<ConversationRowProps> = ({
  label,
  timestamp,
  busy,
  onOpen,
  onDelete,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const { t } = useTranslation();

  const renderDeleteAction = (
    _progress: SharedValue<number>,
    translation: SharedValue<number>
  ) => <DeleteAction translation={translation} onPress={onDelete} />;

  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={DELETE_ACTION_WIDTH / 2}
      overshootRight={false}
      enabled={!busy}
      renderRightActions={renderDeleteAction}
      containerStyle={styles.rowContainer}
    >
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={onOpen}
        disabled={busy}
        // Swiping is not discoverable on its own, and is awkward to reach with
        // one hand on a long list; long-press offers the same delete.
        onLongPress={onDelete}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t('holo.history.openHint')}
      >
        <Card style={styles.rowCard} padding={spacing.base}>
          <View style={styles.rowInner}>
            <View style={styles.rowText}>
              <FitText style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>
                {label}
              </FitText>
              <Text style={[styles.rowDate, { color: colors.textSecondary }]} numberOfLines={1}>
                {timestamp}
              </Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={colors.deepTurquoise} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
            )}
          </View>
        </Card>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
};

interface ConversationRowV2Props {
  /** The topic, small and turquoise, over the chat's own title (Chats board, 17 Nov). */
  eyebrow?: string;
  title: string;
  preview: string | null;
  time: string;
  holoImage?: number;
  busy: boolean;
  divider: boolean;
  onOpen: () => void;
  onDelete: () => void;
  testID?: string;
}

/** A v2 row: Holo disc · topic or title · preview · short time. Same swipe and long-press delete. */
const ConversationRowV2: React.FC<ConversationRowV2Props> = ({ eyebrow, title, preview, time, holoImage, busy, divider, onOpen, onDelete, testID }) => {
  const { colors } = useTheme();
  const p = chatV2Palette(colors);
  const { t } = useTranslation();
  const renderDeleteAction = (_progress: SharedValue<number>, translation: SharedValue<number>) => (
    <DeleteAction translation={translation} onPress={onDelete} />
  );
  return (
    <ReanimatedSwipeable friction={2} rightThreshold={DELETE_ACTION_WIDTH / 2} overshootRight={false} enabled={!busy} renderRightActions={renderDeleteAction}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={onOpen}
        disabled={busy}
        onLongPress={onDelete}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={t('holo.history.openHint')}
        style={[styles.rowV2, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.hairline }]}
        testID={testID}
      >
        <HoloDisc size={40} imageSource={holoImage} />
        <View style={styles.rowText}>
          {eyebrow ? (
            <Text style={[styles.rowEyebrowV2, { color: p.primary }]} numberOfLines={1}>
              {eyebrow.toUpperCase()}
            </Text>
          ) : null}
          <Text style={[styles.rowTitleV2, { color: p.text }]} numberOfLines={1}>
            {title}
          </Text>
          {preview ? (
            <Text style={[styles.rowPreviewV2, { color: p.muted }]} numberOfLines={1}>
              {preview}
            </Text>
          ) : null}
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={p.primary} />
        ) : (
          <Text style={[styles.rowTimeV2, { color: p.muted }]} numberOfLines={1}>
            {time}
          </Text>
        )}
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
};

const DeleteAction: React.FC<{ translation: SharedValue<number>; onPress: () => void }> = ({
  translation,
  onPress,
}) => {
  const theme = useTheme();
  const { t } = useTranslation();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translation.value + DELETE_ACTION_WIDTH }],
  }));

  return (
    <Reanimated.View style={[styles.deleteAction, animatedStyle]}>
      <TouchableOpacity
        style={[styles.deleteButton, { backgroundColor: theme.colors.critical }]}
        onPress={onPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('holo.history.delete')}
      >
        <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
        <FitText style={styles.deleteText} numberOfLines={1}>
          {t('holo.history.delete')}
        </FitText>
      </TouchableOpacity>
    </Reanimated.View>
  );
};

export interface ChatHistoryPanelProps {
  /** Which chat this history belongs to. */
  scope: ChatScope;
  /** The recipe, shopping list or topic a scoped history is about. */
  scopeId?: string | null;
  /** Main history only: list the topic chats too, in sections by topic. */
  groupByTopic?: boolean;
  /**
   * Load the conversation into the chat it came from. Returning false shows the
   * "could not open" alert and leaves the list up. The row is passed along so a
   * grouped list can send a topic conversation to its topic chat.
   */
  onOpen: (conversationId: string, conversation: ChatConversationSummary) => Promise<boolean>;
  onNewChat: () => void;
  onBack: () => void;
  /**
   * A conversation was deleted. Lets the chat behind this list reset itself if
   * the row that just went was the one it had open.
   */
  onDeleted?: (conversationId: string) => void;
  /**
   * `v2` is the chat redesign's "Your chats" (mockup 00-chatref-2): kicker and
   * big title, a search field, rows with Holo in date buckets. Default = the
   * list as the recipe and shopping panels have always shown it.
   */
  variant?: 'legacy' | 'v2';
}

export const ChatHistoryPanel: React.FC<ChatHistoryPanelProps> = ({
  scope,
  scopeId,
  groupByTopic = false,
  onOpen,
  onNewChat,
  onBack,
  onDeleted,
  variant = 'legacy',
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const p = chatV2Palette(colors);
  const isV2 = variant === 'v2';
  const locale = useLanguageStore((state) => state.language) || 'en';

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const [conversations, setConversations] = React.useState<ChatConversationSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [openingId, setOpeningId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      setConversations(
        await chatService.listConversations(scope, scopeId, { includeTopics: groupByTopic })
      );
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [scope, scopeId, groupByTopic]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleOpen = React.useCallback(
    async (conversation: ChatConversationSummary) => {
      if (openingId || deletingId) return;
      setOpeningId(conversation.id);
      try {
        const opened = await onOpen(conversation.id, conversation);
        if (!opened) {
          holoAlert(t('holo.history.openFailedTitle'), t('holo.history.openFailedMessage'));
        }
      } catch {
        holoAlert(t('holo.history.openFailedTitle'), t('holo.history.openFailedMessage'));
      } finally {
        setOpeningId(null);
      }
    },
    [openingId, deletingId, onOpen, t]
  );

  const handleDelete = React.useCallback(
    (conversation: ChatConversationSummary) => {
      if (deletingId) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      holoAlert(
        t('holo.history.deleteTitle'),
        t('holo.history.deleteMessage'),
        [
          { text: t('holo.history.cancel'), style: 'cancel' },
          {
            text: t('holo.history.delete'),
            style: 'destructive',
            onPress: async () => {
              setDeletingId(conversation.id);
              try {
                const deleted = await chatService.deleteConversation(conversation.id);
                if (!deleted) {
                  holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
                  return;
                }
                // Drop the row locally rather than re-fetching: the server has
                // confirmed it is gone, and a refetch would blank the list for
                // a moment for no new information.
                setConversations((current) => current.filter((c) => c.id !== conversation.id));
                onDeleted?.(conversation.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch {
                holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
              } finally {
                setDeletingId(null);
              }
            },
          },
        ],
        { cancelable: true }
      );
    },
    [deletingId, onDeleted, t]
  );

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator size="small" color={colors.deepTurquoise} />
        </View>
      );
    }

    if (loadFailed) {
      return (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={44} color={colors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {t('holo.history.loadFailedTitle')}
          </Text>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {t('holo.history.loadFailedMessage')}
          </Text>
          <TouchableOpacity
            style={[styles.retryButton, { borderColor: colors.deepTurquoise }]}
            onPress={load}
            activeOpacity={0.8}
          >
            <Text style={[styles.retryText, { color: colors.deepTurquoise }]}>
              {t('holo.history.retry')}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (conversations.length === 0) {
      return (
        <View style={styles.centered}>
          <Ionicons name="chatbubbles-outline" size={44} color={colors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {t('holo.history.emptyTitle')}
          </Text>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {scope === 'main'
              ? t('holo.history.emptySubtitle')
              : t('holo.history.emptySubtitleScoped')}
          </Text>
        </View>
      );
    }

    if (isV2) {
      // What a row is called: the topic for the grouped main list (the
      // conversation's own title becomes the preview), the title otherwise.
      const labelOf = (c: ChatConversationSummary) =>
        groupByTopic ? (isChatTopic(c.topic) ? t(topicTitleKey(c.topic)) : t('holo.history.general')) : c.title?.trim() || t('holo.history.untitled');
      const previewOf = (c: ChatConversationSummary) => (groupByTopic ? c.title?.trim() || null : null);
      const needle = query.trim().toLowerCase();
      const shown = needle
        ? conversations.filter((c) => `${labelOf(c)} ${c.title ?? ''}`.toLowerCase().includes(needle))
        : conversations;
      if (shown.length === 0) {
        return (
          <View style={styles.centered}>
            <Text style={[styles.emptyText, { color: p.muted }]}>{t('holoChatV2.history.no_matches')}</Text>
          </View>
        );
      }
      return groupConversationsByDate(shown).map((section) => (
        <View key={section.key} testID={`history-bucket-${section.key}`}>
          <Text style={[styles.kickerV2, { color: p.kicker }]}>{t(`holoChatV2.history.${section.key}`)}</Text>
          <View style={styles.groupV2}>
            {section.conversations.map((conversation, index) => (
              <ConversationRowV2
                key={conversation.id}
                eyebrow={groupByTopic ? labelOf(conversation) : undefined}
                title={groupByTopic ? previewOf(conversation) ?? labelOf(conversation) : labelOf(conversation)}
                preview={null}
                time={shortConversationTime(conversation.lastMessageAt, locale)}
                holoImage={isChatTopic(conversation.topic) ? topicHoloImage(conversation.topic) : undefined}
                busy={deletingId === conversation.id || openingId === conversation.id}
                divider={index < section.conversations.length - 1}
                onOpen={() => handleOpen(conversation)}
                onDelete={() => handleDelete(conversation)}
                testID={`history-row-${conversation.id}`}
              />
            ))}
          </View>
        </View>
      ));
    }

    const renderRow = (conversation: ChatConversationSummary) => (
      <ConversationRow
        key={conversation.id}
        label={conversation.title?.trim() || t('holo.history.untitled')}
        timestamp={formatConversationDate(
          conversation.lastMessageAt,
          locale,
          t('holo.history.today'),
          t('holo.history.yesterday')
        )}
        busy={deletingId === conversation.id || openingId === conversation.id}
        onOpen={() => handleOpen(conversation)}
        onDelete={() => handleDelete(conversation)}
      />
    );

    const sections = groupByTopic ? groupConversationsByTopic(conversations) : [];
    // Without any topic chats there is nothing to group, and the list reads
    // exactly as it did before topics existed.
    const hasTopicSections = sections.some((section) => section.key !== 'general');
    if (hasTopicSections) {
      return sections.map((section, index) => (
        <View key={section.key} testID={`history-section-${section.key}`}>
          <Text
            style={[
              styles.sectionLabel,
              index > 0 && styles.sectionLabelFollowing,
              { color: colors.textSecondary },
            ]}
          >
            {section.key === 'general' ? t('holo.history.general') : t(topicTitleKey(section.key))}
          </Text>
          {section.conversations.map(renderRow)}
        </View>
      ));
    }

    return (
      <>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          {t('holo.history.sectionLabel')}
        </Text>
        {conversations.map(renderRow)}
      </>
    );
  };

  return (
    // Own gesture root: the scoped panels render this inside a Modal, which the
    // app's root view does not reach on native, and swipe-to-delete would be
    // dead there without it. Nesting a root is supported and a no-op elsewhere.
    <GestureHandlerRootView style={styles.gestureRoot}>
      <ScreenBackground variant="hero">
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
          {isV2 ? (
            <View style={styles.headerV2} testID="history-header-v2">
              <RoundButton icon="back" label={t('holo.history.back')} onPress={onBack} />
              <View style={styles.headerTextV2}>
                <FitText style={[styles.headerTitleV2, { color: colors.text }]} numberOfLines={1}>
                  {t('holoChatV2.history.title')}
                </FitText>
              </View>
              <RoundButton icon="compose" label={t('holo.history.newChat')} onPress={onNewChat} />
            </View>
          ) : (
          <View style={styles.header}>
            <TouchableOpacity
              onPress={onBack}
              style={styles.headerButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t('holo.history.back')}
            >
              <Ionicons name="chevron-back" size={28} color={colors.text} />
            </TouchableOpacity>

            <FitText style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
              {t('holo.history.title')}
            </FitText>

            <TouchableOpacity
              onPress={onNewChat}
              style={styles.headerButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t('holo.history.newChat')}
            >
              <Ionicons name="create-outline" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>
          )}

          {isV2 && !loading && !loadFailed && conversations.length > 0 ? (
            <View style={[styles.searchV2, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}>
              <Ionicons name="search-outline" size={18} color={p.muted} />
              <TextInput
                style={[styles.searchInputV2, { color: p.text }]}
                placeholder={t('holoChatV2.history.search')}
                placeholderTextColor={p.muted}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                returnKeyType="search"
                testID="history-search"
              />
            </View>
          ) : null}

          <ScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
            {renderBody()}
          </ScrollView>

          <ScrollArrows {...arrowProps} />
        </SafeAreaView>
      </ScreenBackground>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  // Chat v2 "Your chats" (mockup 00-chatref-2, 9 Oct).
  headerV2: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  headerTextV2: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  kickerV2: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  kickerHeaderV2: {
    marginBottom: 2,
    marginLeft: 0,
  },
  headerTitleV2: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  headerRoundV2: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchV2: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.base,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    minHeight: 48,
  },
  searchInputV2: {
    flex: 1,
    fontSize: 15,
    paddingVertical: spacing.sm,
  },
  // Chats board (17 Nov): a plain list with hairlines, no card behind it.
  groupV2: {
    marginBottom: spacing.xl,
  },
  rowEyebrowV2: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 2,
    marginBottom: 3,
  },
  rowV2: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowTitleV2: {
    fontSize: 16,
    fontWeight: '600',
  },
  rowPreviewV2: {
    fontSize: 13,
    marginTop: 2,
  },
  rowTimeV2: {
    fontSize: 13,
    marginLeft: spacing.xs,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 18,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  sectionLabel: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  sectionLabelFollowing: {
    marginTop: spacing.md,
  },
  rowContainer: {
    marginBottom: spacing.sm,
  },
  rowCard: {
    borderRadius: 16,
    // No shadow: the swipeable clips to a square to hide the delete button, so a
    // shadow survives only in the rounded corners' nooks — as grey wedges.
    shadowOpacity: 0,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...textStyles.body,
    fontWeight: '600',
  },
  rowDate: {
    ...textStyles.caption,
    marginTop: 2,
  },
  deleteAction: {
    width: DELETE_ACTION_WIDTH,
    justifyContent: 'center',
    paddingLeft: spacing.sm,
  },
  deleteButton: {
    flex: 1,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  deleteText: {
    ...textStyles.micro,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    gap: spacing.sm,
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 18,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  retryButton: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
  },
  retryText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
});
