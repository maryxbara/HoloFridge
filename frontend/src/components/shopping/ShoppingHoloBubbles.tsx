/**
 * Holo's suggestion bubbles on the Shopping List.
 *
 * - `ShoppingHoloBubbles` (reference `shopping/08-holo-tapped-with-chat.jpg`):
 *   tapping the header Holo while it has a red dot. Up to three bubbles fly out
 *   of the icon (short spring, ~60 ms apart), then "Ask Holo about your list ›",
 *   which opens the existing Shopping chat. Tap anywhere else to close.
 * - `ShoppingDailyBubble` (reference `shopping/07-holo-daily-bubble.jpg`): the
 *   one bubble that flies out by itself, at most once a day. It never opens
 *   the chat; tapping the bubble itself (not its +) dismisses it.
 *
 * The suggestions are the old "Ready for your week" rows plus running-low
 * items; the actions are the handlers those rows already had.
 */

import React, { useEffect, useState } from 'react';
import { useOnScreenAnchor } from '@/components/holo/onScreenAnchor';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, type LayoutRectangle, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlowBubble, glowBubbleText } from '@/components/holo/GlowBubble';
import {
  BUBBLE_GAP_BELOW_HOLO as STACK_GAP_BELOW_HOLO,
  BUBBLE_STACK_LEFT as STACK_LEFT,
  BUBBLE_STACK_RIGHT as STACK_RIGHT,
  BUBBLE_STEP_INSET as STEP_INSET,
  BubbleBackdrop,
  BubbleFrame,
  FlyIn,
  Trail,
  bubbleKitStyles,
  useReduceMotion,
} from '@/components/holo/HoloBubbleKit';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';
import type { BubbleKind } from '@/shopping/redesign';

export interface BubbleView {
  id: string;
  kind: BubbleKind;
  label: string;
  text: string;
  emoji: string | null;
  action: 'add' | 'review';
  actionLabel: string;
}

const BubbleBody: React.FC<{ bubble: BubbleView; done: boolean; onAction: () => void; testID: string }> = ({ bubble, done, onAction, testID }) => {
  const colors = useTheme().colors;
  return (
    <BubbleFrame
      tile={bubble.emoji ? <HoloEmoji emoji={bubble.emoji} size={20} /> : <Ionicons name="cash-outline" size={17} color={colors.mintTeal} />}
      eyebrow={bubble.label}
      eyebrowTone={bubble.kind === 'essentials' ? 'warning' : 'teal'}
      text={bubble.text}
      action={
        bubble.action === 'add' ? (
          <TouchableOpacity
            onPress={onAction}
            disabled={done}
            accessibilityRole="button"
            accessibilityLabel={bubble.actionLabel}
            style={[bubbleKitStyles.roundAction, { backgroundColor: done ? 'transparent' : colors.deepTurquoise, borderColor: colors.cardBorder, borderWidth: done ? 1 : 0 }]}
            testID={`${testID}-action`}
          >
            <Ionicons name={done ? 'checkmark' : 'add'} size={18} color={done ? colors.textSecondary : colors.luxuryBlack} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={onAction} accessibilityRole="button" style={[styles.pill, { backgroundColor: colors.deepTurquoise }]} testID={`${testID}-action`}>
            <Text style={[styles.pillText, { color: colors.luxuryBlack }]}>{bubble.actionLabel}</Text>
          </TouchableOpacity>
        )
      }
    />
  );
};

export interface ShoppingHoloBubblesProps {
  visible: boolean;
  anchor: LayoutRectangle | null;
  bubbles: readonly BubbleView[];
  askLabel: string;
  closeHint: string;
  closeA11y: string;
  /** The header Holo, drawn sharp above the blur at `anchor`. */
  holo?: React.ReactNode;
  onAsk: () => void;
  /** Return true when the overlay should close (e.g. Review opens a sheet). */
  onAction: (bubble: BubbleView) => boolean | void;
  onClose: () => void;
  testID?: string;
}

export const ShoppingHoloBubbles: React.FC<ShoppingHoloBubblesProps> = ({ visible, anchor: measuredAnchor, bubbles, askLabel, closeHint, closeA11y, holo, onAsk, onAction, onClose, testID = 'shopping-holo-bubbles' }) => {
  const colors = useTheme().colors;
  const reduce = useReduceMotion();
  // 4 Dec 2026 (Mariia): opened by itself on a scrolled page, the bubble stays in view.
  const anchor = useOnScreenAnchor(measuredAnchor);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!visible) setDone(new Set());
  }, [visible]);

  if (!visible) return null;
  const top = anchor ? anchor.y + anchor.height + STACK_GAP_BELOW_HOLO : spacing['4xl'] * 3;

  const act = (b: BubbleView) => {
    if (b.action === 'add') setDone((s) => new Set(s).add(b.id));
    if (onAction(b) === true) onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeA11y} testID={`${testID}-backdrop`}>
        <BubbleBackdrop />
        {anchor && holo ? (
          <View style={[styles.holo, { left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height }]} pointerEvents="none">
            {holo}
          </View>
        ) : null}
        {anchor ? <Trail style={{ top: anchor.y + anchor.height + 6, left: anchor.x + anchor.width / 2 + 4 }} /> : null}
        <View style={[styles.stack, { top, left: STACK_LEFT, right: STACK_RIGHT }]} testID={testID}>
          {bubbles.map((b, i) => (
            <FlyIn key={b.id} index={i} reduce={reduce} style={[styles.bubbleWrap, { marginLeft: i * STEP_INSET }]}>
              <GlowBubble contentStyle={styles.content} accessibilityLabel={`${b.label}. ${b.text}`} testID={`${testID}-${b.kind}`}>
                <BubbleBody bubble={b} done={done.has(b.id)} onAction={() => act(b)} testID={`${testID}-${b.kind}`} />
              </GlowBubble>
            </FlyIn>
          ))}
          <FlyIn index={bubbles.length} reduce={reduce} style={styles.askWrap}>
            <GlowBubble
              onPress={() => {
                onClose();
                onAsk();
              }}
              contentStyle={styles.askContent}
              accessibilityLabel={askLabel}
              testID={`${testID}-ask`}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.mintTeal} />
              <Text style={[styles.askText, { color: colors.text }]} numberOfLines={1}>
                {askLabel}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.mintTeal} />
            </GlowBubble>
          </FlyIn>
          <Text style={[bubbleKitStyles.hint, styles.hint, { color: colors.textTertiary }]}>{closeHint}</Text>
        </View>
      </Pressable>
    </Modal>
  );
};

export interface ShoppingDailyBubbleProps {
  bubble: BubbleView;
  moreLabel: string | null;
  dismissA11y: string;
  onAction: (bubble: BubbleView) => void;
  onDismiss: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const ShoppingDailyBubble: React.FC<ShoppingDailyBubbleProps> = ({ bubble, moreLabel, dismissA11y, onAction, onDismiss, style, testID = 'shopping-daily-bubble' }) => {
  const colors = useTheme().colors;
  const reduce = useReduceMotion();
  const [done, setDone] = useState(false);
  return (
    <FlyIn index={0} reduce={reduce} style={style}>
      <Trail style={styles.dailyTrail} />
      <GlowBubble onPress={onDismiss} contentStyle={styles.content} accessibilityLabel={`${bubble.label}. ${bubble.text}. ${dismissA11y}`} testID={testID}>
        <BubbleBody
          bubble={bubble}
          done={done}
          onAction={() => {
            if (bubble.action === 'add') setDone(true);
            onAction(bubble);
          }}
          testID={testID}
        />
      </GlowBubble>
      {moreLabel ? <Text style={[styles.more, { color: colors.mintTeal }]}>{moreLabel}</Text> : null}
    </FlyIn>
  );
};

const styles = StyleSheet.create({
  holo: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dailyTrail: { top: -34, right: 30 },
  stack: { position: 'absolute' },
  bubbleWrap: { marginBottom: spacing.base },
  content: bubbleKitStyles.content,
  pill: { height: 28, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 13, fontWeight: '700' },
  askWrap: { alignSelf: 'flex-end', width: 254 },
  askContent: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  askText: { ...glowBubbleText, flex: 1, fontSize: 14, marginHorizontal: spacing.sm },
  // Centred on the screen, not on the stack (the stack sits right of centre).
  hint: { marginRight: STACK_LEFT - STACK_RIGHT },
  more: { fontSize: 11, lineHeight: 15, alignSelf: 'flex-end', marginTop: 6 },
});
