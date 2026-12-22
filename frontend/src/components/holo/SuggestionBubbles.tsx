/**
 * Speech bubbles under a widget's Holo button (S14, Part C2): up to three
 * one-sentence suggestions for that widget, each with one action. Tapping a
 * bubble goes there; tapping anywhere else closes. Opening marks the cards as
 * seen (clears the red dot).
 *
 * Same look as the Shopping List bubbles (reference `shopping/08`, Mariia,
 * 9 Oct): frosted backdrop, Holo sharp on its disc, three dots, glass bubbles
 * with a tile, an eyebrow and a round arrow, springing out one after another.
 *
 * Rendered in a transparent Modal so it floats above the scroll view without
 * the widget needing to know. Positioned below the anchor the trigger measured.
 *
 * The Profile header passes its in-app notifications too (9 Oct: the bell is
 * gone): they come first, in the same bubble, and opening marks them read.
 */

import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';
import { GlowBubble, glowBubbleText } from './GlowBubble';
import { HoloHologram } from './HoloHologram';
import { useOnScreenAnchor } from './onScreenAnchor';
import {
  BUBBLE_GAP_BELOW_HOLO,
  BUBBLE_STACK_LEFT,
  BUBBLE_STACK_RIGHT,
  BUBBLE_STEP_INSET,
  BubbleBackdrop,
  BubbleFrame,
  FlyIn,
  Trail,
  bubbleKitStyles,
  useReduceMotion,
} from './HoloBubbleKit';
import type { Card as GuideCardModel } from '@/guide/rules';
import { cardRecipe, runCardAction, runFallbackTarget } from '@/guide/navigate';
import { cardBody, fallbackText } from '@/guide/copy';
import { FALLBACK_ICON } from '@/guide/fallback';
import { useHoloFallback } from '@/guide/useHoloFallback';
import { useGuideStore } from '@/guide/store';
import { notificationIcon, openNotification } from '@/guide/notificationBubbles';
import { useNotificationStore, type AppNotification } from '@/store/useNotificationStore';

/** A bubble a widget writes itself rather than a guide card (Analytics, 12 Oct). */
export interface HoloBubbleItem {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  eyebrow: string;
  text: string;
  /** A link under the sentence ("Open list ›"). */
  detail?: string | null;
  /** The round arrow on the right; on by default. */
  arrow?: boolean;
  onPress: () => void;
}

export interface SuggestionBubblesProps {
  visible: boolean;
  anchor: LayoutRectangle | null;
  cards: readonly GuideCardModel[];
  onClose: () => void;
  /** Lets a page handle a card itself (Recipes: the daily pick). Return true when handled. */
  onAction?: (card: GuideCardModel) => boolean | void;
  /**
   * In-app notifications shown as bubbles ahead of the cards (Profile, 9 Oct:
   * the bell is gone, Holo carries them). Opening marks them read.
   */
  notifications?: readonly AppNotification[];
  /** Bubbles shown after the notifications and before the cards, each with its own action. */
  items?: readonly HoloBubbleItem[];
  /** The Holo on the disc while the bubbles are open — the same one as the trigger that opened them. */
  holoImage?: number;
  /** A pill under the bubbles with a chevron (Home: "Here's what I'd do now ›"). */
  footer?: { label: string; onPress: () => void } | null;
  /** Closes by itself after this long (the header Holo's line fades after 4 s). */
  autoCloseMs?: number;
  testID?: string;
}

/** Tile icon per destination; the eyebrow label lives under `guide.bubbles_kind.*`. */
const DESTINATION_ICON: Record<GuideCardModel['destination'], React.ComponentProps<typeof Ionicons>['name']> = {
  recipe: 'restaurant-outline',
  recipes: 'restaurant-outline',
  inventory: 'cube-outline',
  kcal: 'flame-outline',
  camera: 'camera-outline',
  shopping: 'cart-outline',
  health: 'heart-outline',
  plan: 'calendar-outline',
  profile: 'person-outline',
  none: 'sparkles-outline',
};

const NO_NOTIFICATIONS: readonly AppNotification[] = [];
const NO_ITEMS: readonly HoloBubbleItem[] = [];

export const SuggestionBubbles: React.FC<SuggestionBubblesProps> = ({ visible, anchor: measuredAnchor, cards, onClose, onAction, notifications = NO_NOTIFICATIONS, items = NO_ITEMS, holoImage, footer, autoCloseMs, testID = 'suggestion-bubbles' }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const empty = cards.length === 0 && notifications.length === 0 && items.length === 0;
  const fallbackLine = useHoloFallback(visible && empty);
  const navigation = useNavigation<any>();
  const { width: screenW } = useWindowDimensions();
  // 4 Dec 2026 (Mariia): opened by itself on a scrolled page, the bubble stays in view.
  const anchor = useOnScreenAnchor(measuredAnchor);
  const markSeen = useGuideStore((s) => s.markSeen);
  const markRead = useNotificationStore((s) => s.markRead);
  const reduce = useReduceMotion();

  // Keyed on the card types, not the array: the host builds a new array every render.
  const cardKey = cards.map((c) => c.type).join('|');
  useEffect(() => {
    if (visible) markSeen(cards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, cardKey, markSeen]);

  // Opening the bubbles reads the notifications, the way it marks the cards seen.
  const unreadKey = notifications.filter((n) => !n.read).map((n) => n.id).join('|');
  useEffect(() => {
    if (!visible || !unreadKey) return;
    for (const n of notifications) if (!n.read) void markRead(n.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, unreadKey, markRead]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!visible || !autoCloseMs) return;
    const timer = setTimeout(() => closeRef.current(), autoCloseMs);
    return () => clearTimeout(timer);
  }, [visible, autoCloseMs]);

  if (!visible) return null;

  const top = anchor ? anchor.y + anchor.height + BUBBLE_GAP_BELOW_HOLO : spacing['4xl'] * 3;
  // The stack hangs off the right edge like the shopping one; a Holo sitting further left pulls it under itself.
  const stackLeft = anchor ? Math.max(BUBBLE_STACK_LEFT, Math.min(anchor.x - 220, screenW - BUBBLE_STACK_RIGHT - 300)) : BUBBLE_STACK_LEFT;
  const holoSize = anchor ? Math.max(anchor.width, anchor.height) + 12 : 0;

  const act = (card: GuideCardModel) => {
    onClose();
    if (onAction && onAction(card) === true) return;
    runCardAction(card, navigation);
  };
  const actNotification = (n: AppNotification) => {
    onClose();
    openNotification(n, navigation);
  };
  const actItem = (item: HoloBubbleItem) => {
    onClose();
    item.onPress();
  };
  const fallback = fallbackText(t, fallbackLine, i18n.language);
  const actFallback = () => {
    onClose();
    runFallbackTarget(fallbackLine.target, navigation);
  };

  return (
    <Modal visible transparent animationType={reduce ? 'none' : 'fade'} onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('guide.bubbles_close_a11y')} testID={`${testID}-backdrop`}>
        <BubbleBackdrop />
        {anchor ? (
          <View
            pointerEvents="none"
            style={[
              styles.holo,
              {
                left: anchor.x + anchor.width / 2 - holoSize / 2,
                top: anchor.y + anchor.height / 2 - holoSize / 2,
                width: holoSize,
                height: holoSize,
                borderRadius: holoSize / 2,
                backgroundColor: isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(50, 192, 181, 0.38)',
                borderColor: colors.deepTurquoise,
                shadowColor: colors.deepTurquoise,
              },
            ]}
          >
            <HoloHologram size={Math.round(holoSize * 0.8)} intensity={0.8} interactive={false} animationState="idle" imageSource={holoImage} />
          </View>
        ) : null}
        {anchor ? <Trail style={{ top: anchor.y + anchor.height + 6, left: anchor.x + anchor.width / 2 + 4 }} /> : null}
        <View style={[styles.stack, { top, left: stackLeft, right: BUBBLE_STACK_RIGHT }]} testID={testID}>
          {empty ? (
            <FlyIn index={0} reduce={reduce} style={styles.bubbleWrap}>
              <GlowBubble onPress={actFallback} accessibilityLabel={fallback} contentStyle={bubbleKitStyles.content} testID={`${testID}-empty`}>
                <BubbleFrame
                  tile={<Ionicons name={FALLBACK_ICON[fallbackLine.id]} size={17} color={colors.text} />}
                  eyebrow={t('guide.bubbles_kind.none')}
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
          {notifications.map((n, i) => (
            <FlyIn key={n.id} index={i} reduce={reduce} style={[styles.bubbleWrap, { marginLeft: i * BUBBLE_STEP_INSET }]}>
              <GlowBubble onPress={() => actNotification(n)} accessibilityLabel={`${n.title}. ${n.body}`} contentStyle={bubbleKitStyles.content} testID={`${testID}-notification-${n.id}`}>
                <BubbleFrame
                  tile={<Ionicons name={notificationIcon(n)} size={17} color={colors.mintTeal} />}
                  eyebrow={n.title || t('guide.bubbles_kind.none')}
                  text={n.body || n.title}
                  action={
                    <View style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]}>
                      <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
                    </View>
                  }
                />
              </GlowBubble>
            </FlyIn>
          ))}
          {items.map((item, i) => {
            const at = notifications.length + i;
            return (
              <FlyIn key={item.key} index={at} reduce={reduce} style={[styles.bubbleWrap, { marginLeft: at * BUBBLE_STEP_INSET }]}>
                <GlowBubble onPress={() => actItem(item)} accessibilityLabel={item.text} contentStyle={bubbleKitStyles.content} testID={`${testID}-item-${item.key}`}>
                  <BubbleFrame
                    tile={<Ionicons name={item.icon} size={17} color={colors.mintTeal} />}
                    eyebrow={item.eyebrow}
                    text={item.text}
                    detail={item.detail ?? null}
                    action={
                      item.arrow === false ? undefined : (
                        <View style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]}>
                          <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
                        </View>
                      )
                    }
                  />
                </GlowBubble>
              </FlyIn>
            );
          })}
          {cards.map((card, i) => {
            const body = cardBody(t, card);
            if (!body) return null;
            // The exact recipe Holo means, when one resolves (8 Oct).
            const pick = cardRecipe(card);
            const at = notifications.length + items.length + i;
            return (
              <FlyIn key={card.type} index={at} reduce={reduce} style={[styles.bubbleWrap, { marginLeft: at * BUBBLE_STEP_INSET }]}>
                <GlowBubble onPress={() => act(card)} accessibilityLabel={body} contentStyle={bubbleKitStyles.content} testID={`${testID}-${card.type}`}>
                  <BubbleFrame
                    tile={<Ionicons name={DESTINATION_ICON[card.destination]} size={17} color={colors.mintTeal} />}
                    eyebrow={t(`guide.bubbles_kind.${card.destination}`)}
                    text={body}
                    detail={pick?.title ?? null}
                    action={
                      <View style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]}>
                        <Ionicons name={card.destination === 'camera' ? 'camera-outline' : 'arrow-forward'} size={16} color={colors.luxuryBlack} />
                      </View>
                    }
                  />
                </GlowBubble>
              </FlyIn>
            );
          })}
          {footer ? (
            <FlyIn index={Math.max(notifications.length + items.length + cards.length, 1)} reduce={reduce} style={styles.footerWrap}>
              <GlowBubble
                onPress={() => {
                  onClose();
                  footer.onPress();
                }}
                contentStyle={styles.footerContent}
                accessibilityLabel={footer.label}
                testID={`${testID}-footer`}
              >
                <Ionicons name="sparkles-outline" size={15} color={colors.mintTeal} />
                <Text style={[styles.footerText, { color: colors.text }]} numberOfLines={1}>
                  {footer.label}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.mintTeal} />
              </GlowBubble>
            </FlyIn>
          ) : null}
          <Text style={[bubbleKitStyles.hint, styles.hint, { color: colors.textTertiary }]}>{t('guide.bubbles_hint')}</Text>
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  holo: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 2, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.55, shadowRadius: 12 },
  stack: { position: 'absolute' },
  bubbleWrap: { marginBottom: spacing.base },
  // The fridge page's "Ask Holo" pill (FridgeHoloBubbles), same size and place.
  footerWrap: { alignSelf: 'flex-end', width: 254 },
  footerContent: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  footerText: { ...glowBubbleText, flex: 1, fontSize: 14, marginHorizontal: spacing.sm },
  // Centred on the screen, not on the stack.
  hint: { marginRight: BUBBLE_STACK_LEFT - BUBBLE_STACK_RIGHT },
});
