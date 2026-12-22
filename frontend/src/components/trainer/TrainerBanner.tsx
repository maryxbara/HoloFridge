/**
 * Coach Line in-app banner (coach_line): a new trainer message while the app
 * is open slides in at the top for 4 s. Tap opens the chat, swipe up closes
 * it. No sound, no haptic, no badge.
 *
 * It reads the page bubbles' thread snapshot, so it adds no polling: pages
 * refresh it on focus, and a foreground trainer push refreshes it at once.
 * The first snapshot after launch is the baseline (those messages stay page
 * bubbles); a later unhandled trainer message shows here once and is marked
 * handled, so the page bubble does not repeat it. Never over the chat or the
 * Coach space, never with the keyboard up.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useTrainerBubbleStore } from '@/store/useTrainerBubbleStore';
import { isFeatureEnabled } from '@/services/featureFlags';
import { navigationRef } from '@/navigation/navigationRef';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import { spacing, textStyles } from '@/theme';
import { isUnhandled } from './bubble/trainerBubbleRules';
import { parseBody } from './thread/trainerThreadFormat';
import { TrainerAvatar } from './TrainerAvatar';

export const BANNER_MS = 4000;
/** Where the conversation is already in view. */
const QUIET_ROUTES = new Set(['TrainerThread', 'CoachSpace']);

const LABEL: Record<string, string> = {
  recipe: 'recipe',
  shopping_items: 'shopping',
  academy_lesson: 'lesson',
  meal_plan: 'plan',
  workout_note: 'note',
  product_advice: 'advice',
};

/** The newest trainer message that arrived after the baseline and was not shown anywhere yet. */
export function pickBannerMessage(thread: ThreadState | null, handled: readonly string[], seen: ReadonlySet<string>): ThreadMessage | null {
  if (!thread?.link) return null;
  for (let i = thread.messages.length - 1; i >= 0; i -= 1) {
    const m = thread.messages[i];
    if (m && !seen.has(m.btMessageId) && isUnhandled(m, handled)) return m;
  }
  return null;
}

export const TrainerBanner: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const keyboard = useKeyboardVisible();
  const thread = useTrainerBubbleStore((s) => s.thread);
  const [shown, setShown] = useState<{ message: ThreadMessage; name: string | null } | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!thread) return;
    const ids = thread.messages.map((m) => m.btMessageId);
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const store = useTrainerBubbleStore.getState();
    const next = pickBannerMessage(thread, store.handled, seen.current);
    ids.forEach((id) => seen.current!.add(id));
    if (!next || !isFeatureEnabled('coach_line') || keyboard) return;
    const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
    if (route && QUIET_ROUTES.has(route)) return;
    store.markHandled(next.btMessageId);
    setShown({ message: next, name: thread.link?.trainerName?.trim() || null });
  }, [thread, keyboard]);

  const close = () => {
    Animated.timing(anim, { toValue: 0, duration: reduceMotion ? 120 : 200, useNativeDriver: true }).start(() => setShown(null));
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!shown) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: reduceMotion ? 150 : 250, useNativeDriver: true }).start();
    const timer = setTimeout(() => closeRef.current(), BANNER_MS);
    return () => clearTimeout(timer);
  }, [shown, anim, reduceMotion]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -20) closeRef.current();
      },
    }),
  ).current;

  if (!shown) return null;
  const { message, name } = shown;
  const body = parseBody(message);
  const line =
    body.text?.trim() || body.title?.trim() || body.note?.trim() || t(`trainer.card.label.${LABEL[message.cardType ?? ''] ?? 'recipe'}`);
  const who = name ?? t('home.coach.eyebrow');

  const open = () => {
    close();
    if (navigationRef.isReady()) navigationRef.navigate('TrainerThread' as never);
  };

  const translateY = reduceMotion ? 0 : anim.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.host, { top: insets.top + spacing.xs, opacity: anim, transform: [{ translateY }] }]}
      testID="trainer-banner"
      {...pan.panHandlers}
    >
      <TouchableOpacity
        onPress={open}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={`${t('trainer.banner.a11y', { name: who })} ${line}`}
        style={[styles.card, { borderColor: colors.cardBorder }]}
        testID="trainer-banner-open"
      >
        <BlurView intensity={40} tint={colors.scheme === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scheme === 'light' ? 'rgba(255,255,255,0.6)' : 'rgba(10,10,10,0.55)' }]} />
        <TrainerAvatar name={name} size={36} />
        <View style={styles.body}>
          <View style={styles.top}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              {who}
            </Text>
            <Text style={[styles.now, { color: colors.textSecondary }]}>{t('trainer.banner.now')}</Text>
          </View>
          <Text style={[styles.line, { color: colors.textSecondary }]} numberOfLines={1} testID="trainer-banner-line">
            {line}
          </Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  host: { position: 'absolute', left: spacing.base, right: spacing.base, zIndex: 1000, elevation: 1000 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  body: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...textStyles.body, fontWeight: '600', flexShrink: 1 },
  now: { ...textStyles.caption },
  line: { ...textStyles.caption, marginTop: 2 },
});
