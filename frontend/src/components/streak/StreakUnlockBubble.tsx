/**
 * The recipe Holo kept for a streak milestone (reference
 * `docs/mockups/streak-holo-recipe/streak-01-day7-unlock.jpg`): the header Holo
 * glows above a dimmed Home, dots lead down to a card with the recipe photo,
 * "Open recipe" and "Later". A tap anywhere else closes it. Nothing changes
 * data; "Open recipe" opens the recipe page.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useOnScreenAnchor } from '@/components/holo/onScreenAnchor';
import { FlameCircle } from '@/components/streak/StreakFlame';
import { FlameIcon } from '@/components/streak/FlameIcon';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { useFlameColors } from '@/streak/palette';
import { recipeTimeKcalMeta } from '@/utils/recipeCardMeta';
import { streakRecipeImageUri, type StreakRecipe } from '@/streak/useStreakRecipes';

export interface StreakUnlockBubbleProps {
  visible: boolean;
  /** Window frame of the header Holo. */
  anchor: LayoutRectangle | null;
  day: number;
  recipe: StreakRecipe | undefined;
  /** Day of the next kept recipe, if there is one. */
  nextDay: number | null;
  onOpen: () => void;
  onClose: () => void;
}

const RING_PAD = 6;
const DOTS = [6, 5, 4];
/** Upper bound on the iOS fade-out; opens the recipe even if onDismiss never arrives. */
const DISMISS_FALLBACK_MS = 800;

export const StreakUnlockBubble: React.FC<StreakUnlockBubbleProps> = ({ visible, anchor: measuredAnchor, day, recipe, nextDay, onOpen, onClose }) => {
  // 4 Dec 2026 (Mariia): opened by itself on a scrolled page, the card stays in view.
  const anchor = useOnScreenAnchor(measuredAnchor);
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const { width } = useWindowDimensions();
  const flame = useFlameColors();

  // iOS drops a stack push made while a Modal is still being dismissed, so
  // "Open recipe" hides the Modal first and navigates once it is gone.
  const [opening, setOpening] = useState(false);
  const opened = useRef(false);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (fallback.current) clearTimeout(fallback.current);
  }, []);
  const open = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    if (fallback.current) clearTimeout(fallback.current);
    onOpen();
  }, [onOpen]);
  const onOpenPress = useCallback(() => {
    if (Platform.OS !== 'ios') {
      open();
      return;
    }
    setOpening(true);
    fallback.current = setTimeout(open, DISMISS_FALLBACK_MS);
  }, [open]);

  if (!visible || !anchor) return null;

  const photoUri = streakRecipeImageUri(recipe);

  const ring = anchor.width + RING_PAD * 2;
  const centerX = anchor.x + anchor.width / 2;
  const dotsTop = anchor.y + anchor.height + RING_PAD + spacing.xs;
  const cardTop = dotsTop + DOTS.reduce((sum, d) => sum + d + spacing.xs, 0);
  const meta = recipeTimeKcalMeta(t, {
    minutes: recipe?.minutes,
    kcalPer100g: recipe?.kcalPer100g,
    kcal: recipe?.kcal,
  });
  const footer = nextDay ? t('streak.unlock.footer_next', { day: nextDay }) : t('streak.unlock.footer');

  return (
    <Modal visible={!opening} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose} onDismiss={opening ? open : undefined}>
      <View style={styles.backdrop} testID="streak-unlock">
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('streak.unlock.later')} testID="streak-unlock-backdrop" />

        <View
          pointerEvents="none"
          style={[styles.ring, { left: anchor.x - RING_PAD, top: anchor.y - RING_PAD, width: ring, height: ring, borderColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }]}
        >
          <HoloHologram size={Math.round(anchor.width * 0.9)} intensity={0.9} interactive={false} animationState="idle" />
        </View>
        {DOTS.map((d, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={[styles.dot, { width: d, height: d, left: centerX - d / 2, top: dotsTop + DOTS.slice(0, i).reduce((s, x) => s + x + spacing.xs, 0), backgroundColor: colors.deepTurquoise }]}
          />
        ))}

        <View style={[styles.cardWrap, { top: cardTop, width: width - layout.screenPaddingLarge * 2 }]}>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.deepTurquoise }]}>
            <View style={styles.head}>
              <FlameCircle size={52} />
              <View style={styles.headText}>
                <FitText style={[styles.eyebrow, { color: flame.flame }]} numberOfLines={1}>
                  {t('streak.days_in_row', { count: day })}
                </FitText>
                <Text style={[styles.title, { color: colors.text }]}>{t('streak.unlock.title')}</Text>
              </View>
            </View>

            <View style={styles.photo}>
              {/* The recipe's own photo only (primed by Home while the reward waits), never a placeholder; the area stays empty until it has loaded. */}
              <Image
                source={photoUri ? { uri: photoUri } : null}
                contentFit="cover"
                cachePolicy="memory-disk"
                priority="high"
                transition={150}
                style={StyleSheet.absoluteFill}
                testID="streak-unlock-photo"
              />
              <LinearGradient colors={['transparent', 'rgba(0, 0, 0, 0.78)']} style={styles.shade} pointerEvents="none" />
              <View style={[styles.today, { borderColor: flame.border }]}>
                <FlameIcon size={12} />
                <Text style={styles.todayText}>{t('streak.unlock.today')}</Text>
              </View>
              <View style={styles.caption}>
                {recipe?.title ? <Text style={styles.recipeTitle} numberOfLines={2}>{recipe.title}</Text> : null}
                {meta ? <Text style={styles.meta}>{meta}</Text> : null}
              </View>
            </View>

            <View style={styles.buttons}>
              <TouchableOpacity onPress={onOpenPress} disabled={opening} activeOpacity={0.85} accessibilityRole="button" style={[styles.open, { backgroundColor: colors.deepTurquoise }]} testID="streak-unlock-open">
                <Text style={styles.openText}>{t('streak.unlock.open')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} activeOpacity={0.85} accessibilityRole="button" style={[styles.later, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="streak-unlock-later">
                <Text style={[styles.laterText, { color: colors.text }]}>{t('streak.unlock.later')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={[styles.footer, { color: colors.textTertiary }]} pointerEvents="none">{footer}</Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.62)' },
  ring: {
    position: 'absolute',
    borderRadius: borderRadius.round,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(50, 192, 181, 0.22)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 16,
    elevation: 12,
  },
  dot: { position: 'absolute', borderRadius: borderRadius.round },
  cardWrap: { position: 'absolute', left: layout.screenPaddingLarge },
  card: { borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', padding: spacing.base },
  headText: { flex: 1, marginLeft: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.cardTitle, marginTop: 2 },
  photo: { height: 204, justifyContent: 'flex-end' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '60%' },
  today: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    height: 28,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  todayText: { ...textStyles.caption, color: '#FFFFFF' },
  caption: { paddingHorizontal: spacing.base, paddingBottom: spacing.md },
  recipeTitle: { ...textStyles.body, fontWeight: '600', color: '#FFFFFF' },
  meta: { ...textStyles.caption, color: 'rgba(255, 255, 255, 0.82)', marginTop: 2 },
  buttons: { flexDirection: 'row', gap: spacing.md, padding: spacing.base },
  open: { flex: 1.3, height: 50, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  openText: { ...textStyles.action, color: '#0E1A1A' },
  later: { flex: 1, height: 50, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  laterText: { ...textStyles.action },
  footer: { ...textStyles.caption, textAlign: 'center', marginTop: spacing['2xl'] },
});
