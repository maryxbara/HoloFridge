/**
 * Holo's suggestion bubbles on the fridge page (10 Oct), the same look and
 * behaviour as the Shopping List ones (`components/shopping/ShoppingHoloBubbles`):
 *
 * - `FridgeHoloBubbles`: tapping the header Holo. Up to three bubbles fly out
 *   of the icon, then "Ask Holo about your fridge ›", which opens the main
 *   Holo chat. Tap anywhere else to close.
 * - `FridgeDailyBubble`: the one bubble that flies out by itself, at most once
 *   a day. It never opens the chat; tapping the bubble itself dismisses it.
 *
 * What the bubbles say is decided in `inventory/holoBubbles.ts`; the host turns
 * those into `FridgeBubbleView`s with the strings and the handlers.
 */

import React from 'react';
import { useOnScreenAnchor } from '@/components/holo/onScreenAnchor';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, type LayoutRectangle, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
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
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';
import type { FridgeBubbleKind } from '@/inventory/holoBubbles';
import { fallbackText } from '@/guide/copy';
import { FALLBACK_ICON } from '@/guide/fallback';
import { runFallbackTarget } from '@/guide/navigate';
import { useHoloFallback } from '@/guide/useHoloFallback';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface FridgeBubbleView {
  id: string;
  kind: FridgeBubbleKind;
  icon: IconName;
  label: string;
  tone: 'teal' | 'warning';
  text: string;
  /** A pill with this label; null draws the round arrow instead. */
  actionLabel: string | null;
}

const BubbleBody: React.FC<{ bubble: FridgeBubbleView; onAction: () => void; testID: string }> = ({ bubble, onAction, testID }) => {
  const colors = useTheme().colors;
  return (
    <BubbleFrame
      tile={<Ionicons name={bubble.icon} size={17} color={bubble.tone === 'warning' ? colors.warning : colors.mintTeal} />}
      eyebrow={bubble.label}
      eyebrowTone={bubble.tone}
      text={bubble.text}
      action={
        bubble.actionLabel ? (
          <TouchableOpacity onPress={onAction} accessibilityRole="button" style={[styles.pill, { backgroundColor: colors.deepTurquoise }]} testID={`${testID}-action`}>
            <Text style={[styles.pillText, { color: colors.luxuryBlack }]}>{bubble.actionLabel}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={onAction} accessibilityRole="button" style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]} testID={`${testID}-action`}>
            <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
          </TouchableOpacity>
        )
      }
    />
  );
};

export interface FridgeHoloBubblesProps {
  visible: boolean;
  anchor: LayoutRectangle | null;
  bubbles: readonly FridgeBubbleView[];
  /** The eyebrow of Holo's fallback line, shown alone when there is nothing to suggest. */
  emptyLabel: string;
  askLabel: string;
  closeHint: string;
  closeA11y: string;
  /** The header Holo, drawn sharp above the blur at `anchor`. */
  holo?: React.ReactNode;
  onAsk: () => void;
  onAction: (bubble: FridgeBubbleView) => void;
  onClose: () => void;
  testID?: string;
}

export const FridgeHoloBubbles: React.FC<FridgeHoloBubblesProps> = ({
  visible,
  anchor: measuredAnchor,
  bubbles,
  emptyLabel,
  askLabel,
  closeHint,
  closeA11y,
  holo,
  onAsk,
  onAction,
  onClose,
  testID = 'fridge-holo-bubbles',
}) => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const reduce = useReduceMotion();
  const fallbackLine = useHoloFallback(visible && bubbles.length === 0);
  // 4 Dec 2026 (Mariia): opened by itself on a scrolled page, the bubble stays in view.
  const anchor = useOnScreenAnchor(measuredAnchor);

  if (!visible) return null;
  const fallback = fallbackText(t, fallbackLine, i18n.language);
  const actFallback = () => {
    onClose();
    runFallbackTarget(fallbackLine.target, navigation);
  };
  const top = anchor ? anchor.y + anchor.height + STACK_GAP_BELOW_HOLO : spacing['4xl'] * 3;

  const act = (b: FridgeBubbleView) => {
    onClose();
    onAction(b);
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
          {bubbles.length === 0 ? (
            <FlyIn index={0} reduce={reduce} style={styles.bubbleWrap}>
              <GlowBubble onPress={actFallback} contentStyle={styles.content} accessibilityLabel={`${emptyLabel}. ${fallback}`} testID={`${testID}-empty`}>
                <BubbleFrame
                  tile={<Ionicons name={FALLBACK_ICON[fallbackLine.id]} size={17} color={colors.text} />}
                  eyebrow={emptyLabel}
                  text={fallback}
                  action={
                    fallbackLine.target ? (
                      <View style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]} testID={`${testID}-empty-action`}>
                        <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
                      </View>
                    ) : undefined
                  }
                />
              </GlowBubble>
            </FlyIn>
          ) : null}
          {bubbles.map((b, i) => (
            <FlyIn key={b.id} index={i} reduce={reduce} style={[styles.bubbleWrap, { marginLeft: i * STEP_INSET }]}>
              <GlowBubble contentStyle={styles.content} accessibilityLabel={`${b.label}. ${b.text}`} testID={`${testID}-${b.kind}`}>
                <BubbleBody bubble={b} onAction={() => act(b)} testID={`${testID}-${b.kind}`} />
              </GlowBubble>
            </FlyIn>
          ))}
          <FlyIn index={Math.max(bubbles.length, 1)} reduce={reduce} style={styles.askWrap}>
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

export interface FridgeDailyBubbleProps {
  bubble: FridgeBubbleView;
  moreLabel: string | null;
  dismissA11y: string;
  onAction: (bubble: FridgeBubbleView) => void;
  onDismiss: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const FridgeDailyBubble: React.FC<FridgeDailyBubbleProps> = ({ bubble, moreLabel, dismissA11y, onAction, onDismiss, style, testID = 'fridge-daily-bubble' }) => {
  const colors = useTheme().colors;
  const reduce = useReduceMotion();
  return (
    <FlyIn index={0} reduce={reduce} style={style}>
      <Trail style={styles.dailyTrail} />
      <GlowBubble onPress={onDismiss} contentStyle={styles.content} accessibilityLabel={`${bubble.label}. ${bubble.text}. ${dismissA11y}`} testID={testID}>
        <BubbleBody bubble={bubble} onAction={() => onAction(bubble)} testID={testID} />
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
