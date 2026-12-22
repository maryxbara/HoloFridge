/**
 * A message from the trainer, on the page it belongs to (board-holo-bubbles):
 * Holo's own floating bubble with the kicker "LEGRAM", the trainer's orb above
 * it, and the trainer's name opening the line. Tapping it opens the full
 * message sheet; tapping anywhere else closes it.
 *
 * One bubble at a time, newest first, shown once. It waits a second after the
 * page opens and never shows while the page is covered, the keyboard is up, or
 * the user is unlinked. It sits inside the page, so any sheet the page opens
 * draws above it. Not a push notification: nothing is scheduled or sent.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { GlowBubble } from '@/components/holo/GlowBubble';
import { BubbleBackdrop, BubbleFrame, FlyIn, Trail, bubbleKitStyles } from '@/components/holo/HoloBubbleKit';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useTrainerBubbleStore } from '@/store/useTrainerBubbleStore';
import type { ThreadMessage } from '@/services/trainerApi';
import { spacing } from '@/theme';
import { TrainerCardPreviewModal } from '../thread/TrainerCardPreviewModal';
import { parseBody } from '../thread/trainerThreadFormat';
import { TrainerOrb } from './TrainerOrb';
import { BUBBLE_DELAY_MS, bubbleLine, pickBubble, type BubblePage } from './trainerBubbleRules';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TAB_PLACES = new Set(['home', 'recipes', 'shopping']);

function tileIcon(message: ThreadMessage): IconName {
  if (message.kind === 'text') return 'heart-outline';
  switch (message.cardType) {
    case 'recipe': return 'restaurant-outline';
    case 'meal_plan': return 'calendar-outline';
    case 'shopping_items': return 'cart-outline';
    case 'product_advice': return 'leaf-outline';
    default: return 'heart-outline';
  }
}

export const TrainerBubbleHost: React.FC<{ page: BubblePage }> = ({ page }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const keyboard = useKeyboardVisible();
  const reduceMotion = useReduceMotion();
  const thread = useTrainerBubbleStore((s) => s.thread);
  const handled = useTrainerBubbleStore((s) => s.handled);
  const items = useInventoryStore((s) => s.items);
  const fridgeNames = useMemo(() => items.map((i) => i.name), [items]);

  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState<ThreadMessage | null>(null);
  const [open, setOpen] = useState<ThreadMessage | null>(null);

  useEffect(() => {
    if (!isFocused) {
      setReady(false);
      setShown(null);
      return;
    }
    void useTrainerBubbleStore.getState().refresh();
    const timer = setTimeout(() => setReady(true), BUBBLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isFocused]);

  const candidate = useMemo(
    () => pickBubble(thread, handled, page, fridgeNames),
    [thread, handled, page, fridgeNames],
  );

  useEffect(() => {
    if (!ready || shown || open || keyboard || !candidate) return;
    setShown(candidate);
    useTrainerBubbleStore.getState().markHandled(candidate.btMessageId);
  }, [ready, shown, open, keyboard, candidate]);

  useEffect(() => {
    if (keyboard && shown) setShown(null);
  }, [keyboard, shown]);

  useEffect(() => {
    if (!thread?.link && shown) setShown(null);
  }, [thread?.link, shown]);

  const name = thread?.link?.trainerName?.trim() || t('trainer.plan.yourTrainer');
  const close = () => setShown(null);
  const openSheet = () => {
    if (!shown) return;
    setOpen(shown);
    setShown(null);
  };

  const body = shown ? parseBody(shown) : null;
  const line = shown ? bubbleLine(t, shown, name, i18n.language) : '';
  const bottom = insets.bottom + (TAB_PLACES.has(page.place) ? 104 : spacing.xl);

  return (
    <>
      {shown && isFocused && !keyboard ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={close}
          accessibilityLabel={t('trainer.bubble.closeA11y')}
          testID="trainer-bubble-backdrop"
        >
          <BubbleBackdrop />
          <View style={[styles.stack, { bottom }]} testID="trainer-bubble">
            <View style={styles.orbRow}>
              <TrainerOrb name={thread?.link?.trainerName ?? null} reduceMotion={reduceMotion} />
            </View>
            <Trail style={styles.trail} />
            <FlyIn index={0} reduce={reduceMotion}>
              <GlowBubble
                onPress={openSheet}
                contentStyle={bubbleKitStyles.content}
                accessibilityLabel={t('trainer.bubble.openA11y', { name })}
                testID="trainer-bubble-open"
              >
                <BubbleFrame
                  tile={
                    shown.cardType === 'recipe' && body?.image_url ? (
                      <Image source={{ uri: body.image_url }} style={styles.thumb} />
                    ) : (
                      <Ionicons name={tileIcon(shown)} size={17} color={colors.mintTeal} />
                    )
                  }
                  eyebrow={t('trainer.bubble.kicker')}
                  text={line}
                  action={
                    <TouchableOpacity
                      onPress={openSheet}
                      accessibilityRole="button"
                      accessibilityLabel={t('trainer.bubble.openA11y', { name })}
                      style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]}
                      testID="trainer-bubble-action"
                    >
                      <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
                    </TouchableOpacity>
                  }
                />
              </GlowBubble>
            </FlyIn>
            <Text style={[bubbleKitStyles.hint, { color: colors.textTertiary }]}>{t('trainer.bubble.hint')}</Text>
          </View>
        </Pressable>
      ) : null}
      <TrainerCardPreviewModal
        visible={!!open}
        message={open}
        trainerName={thread?.link?.trainerName ?? null}
        onClose={() => setOpen(null)}
        onActionDone={() => { void useTrainerBubbleStore.getState().refresh(true); }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  stack: { position: 'absolute', left: spacing.lg, right: spacing.lg },
  orbRow: { alignItems: 'flex-end', paddingRight: spacing.sm },
  trail: { position: 'relative', alignSelf: 'flex-end', marginRight: 44, marginVertical: 6 },
  thumb: { width: 34, height: 34, borderRadius: 9 },
});
