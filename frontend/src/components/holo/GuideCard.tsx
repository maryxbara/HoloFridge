/**
 * Holo guide card (A8, B5.9): one sentence, one primary action, "Not now".
 * Recipe cards also get "Next", which is not a dismissal. One card per page per
 * load; the server picks it from the user's own data, never from a model.
 *
 * Mounted behind the `holo_guide` feature flag until the Home / page mockups are
 * approved (Q18): with the flag off nothing renders.
 *
 * Rendered as Holo speaking (Mariia, 8 Oct: "like the hologram message in the
 * Holo guide"): the hologram on the left, the sentence in a turquoise-edged
 * speech bubble on the right, the action as the same pill the guide bubbles
 * use, "Not now" beside it. Same data, same handlers, same test ids.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { isFeatureEnabled } from '@/services/featureFlags';
import { borderRadius, spacing, textStyles } from '@/theme';
import { dismissGuideCard, fetchGuideCard, type GuideHints } from '@/guide/guideApi';
import type { Card as GuideCardModel, GuidePage } from '@/guide/rules';
import { cardRecipe, runCardAction } from '@/guide/navigate';
import { cardAction, cardBody } from '@/guide/copy';
import { useGuideStore } from '@/guide/store';

export interface GuideCardProps {
  page: GuidePage;
  hints?: GuideHints;
  /** Called with the card so a page can run its own action (Recipes: Next on the daily pick). */
  onAction?: (card: GuideCardModel) => boolean | void;
  onNext?: (card: GuideCardModel) => void;
  style?: object;
  /** Another Holo bubble is on screen: keep the card loaded but wait to show it. */
  deferred?: boolean;
  /** Whether the card has something to say, deferred or not, so a page can queue its other bubbles behind it. */
  onReadyChange?: (ready: boolean) => void;
}

export const GuideCard: React.FC<GuideCardProps> = ({ page, hints, onAction, onNext, style, deferred = false, onReadyChange }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const [fetched, setFetched] = useState<GuideCardModel | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const enabled = isFeatureEnabled('holo_guide');
  // S14: with the v2 engine on, the store holds every ranked card for the page
  // and this card shows the first one (the sheet and bubbles show the rest).
  const v2 = enabled && isFeatureEnabled('holo_guide_v2');
  const hintKey = JSON.stringify(hints ?? {});
  const storeCards = useGuideStore((s) => s.cards[page]);
  const storeLoad = useGuideStore((s) => s.load);
  const storeDismiss = useGuideStore((s) => s.dismiss);

  // The store caches a page's cards for a minute; new hints (another storage tab) must not wait for that.
  const v2HintKey = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !isFocused) return;
    if (v2) {
      const hintsChanged = v2HintKey.current !== null && v2HintKey.current !== hintKey;
      v2HintKey.current = hintKey;
      void storeLoad(page, hints, hintsChanged);
      return;
    }
    if (loadedFor === hintKey) return;
    let cancelled = false;
    fetchGuideCard(page, hints).then((c) => {
      if (cancelled) return;
      setFetched(c);
      setLoadedFor(hintKey);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, v2, isFocused, page, hints, hintKey, loadedFor, storeLoad]);

  const shown: GuideCardModel | null = v2 ? storeCards[0] ?? null : fetched;

  const dismiss = useCallback(() => {
    if (!shown) return;
    if (v2) {
      storeDismiss(shown);
      return;
    }
    setFetched(null);
    void dismissGuideCard(shown.type);
  }, [shown, v2, storeDismiss]);

  const act = useCallback(() => {
    if (!shown) return;
    if (onAction && onAction(shown) === true) return;
    runCardAction(shown, navigation);
  }, [shown, navigation, onAction]);

  const body = enabled && shown ? cardBody(t, shown) : null;
  const ready = !!body;
  useEffect(() => {
    if (!onReadyChange) return;
    onReadyChange(ready);
    return () => onReadyChange(false);
  }, [ready, onReadyChange]);

  if (!enabled || !shown || !body || deferred) return null;
  const card = shown;
  const action = cardRecipe(card)?.title || cardAction(t, card); // exact recipe when one resolves (8 Oct)

  return (
    <View style={[styles.wrap, style]} testID="guide-card">
      <View style={styles.holo}>
        <HoloHologram size={46} intensity={0.8} interactive={false} animationState="idle" />
      </View>
      <View pointerEvents="none" style={[styles.tail, { backgroundColor: colors.deepTurquoise }]} />
      <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.deepTurquoise }]}>
        <Text style={[styles.body, { color: colors.text }]} testID={`guide-card-`}>{body}</Text>
        <View style={styles.actions}>
          {action ? (
            <TouchableOpacity onPress={act} style={[styles.pill, { backgroundColor: colors.deepTurquoise }]} accessibilityRole="button" accessibilityLabel={action} testID="guide-action">
              <Text style={[styles.pillText, { color: '#FFFFFF' }]} numberOfLines={1}>
                {action}
              </Text>
            </TouchableOpacity>
          ) : null}
          {card.hasNext && onNext ? (
            <TouchableOpacity onPress={() => onNext(card)} style={styles.link} accessibilityRole="button" accessibilityLabel={t('guide.next')}>
              <Text style={[styles.linkText, { color: colors.textSecondary }]}>{t('guide.next')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={dismiss} style={styles.link} accessibilityRole="button" accessibilityLabel={t('guide.not_now')} testID="guide-not-now">
            <Text style={[styles.linkText, { color: colors.textSecondary }]}>{t('guide.not_now')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.base },
  holo: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs },
  tail: { width: 8, height: 8, borderRadius: borderRadius.round, opacity: 0.8, marginTop: spacing.lg, marginHorizontal: spacing.xs },
  bubble: {
    flex: 1,
    borderRadius: borderRadius.large,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
  },
  // Between the action labels and body (Mariia, 8 Oct: "a bit smaller", then "a little bigger").
  body: { ...textStyles.body, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: spacing.md },
  pill: { minHeight: 36, minWidth: 44, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  pillText: { ...textStyles.caption, fontWeight: '700' },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  linkText: { ...textStyles.action },
});
