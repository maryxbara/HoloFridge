/**
 * Holo upgrade S17: "Let's cook this today." hero (C5, `recipes-lets-cook-today.jpg`).
 * Shows one recipe — the S9 daily pick for Premium, or the top "For you" row
 * for everyone else — with "15 min · 420 kcal · uses 2 expiring products",
 * Cook and Next idea. Next is a fresh pick, not a dismissal; below Premium it
 * is a quiet lock that opens plans. Pure presentation: data comes in as props.
 */

import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { LinearGradient } from 'expo-linear-gradient';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { heroMetaParts } from '@/recipes/rotation';
import { BASE_RECIPE_PHOTO } from '@/widgets/baseRecipePhotos';
import { cardTitle } from '@/utils/recipeTitle';

export interface PickHero {
  title: string;
  /** The same picture RecipeDetail shows for this recipe (remote URL or the local Holo chef). */
  image?: ImageSourcePropType | null;
  minutes?: number | null;
  /** Per serving; shown only when the per-100 g figure is unknown. */
  kcal?: number | null;
  /** Same basis and label as the rail cards and the recipe page ("135 Kcal/100g"). */
  kcalPer100g?: number | null;
  expiringUsed?: number;
  /** Ingredients already in the fridge: the rail's "✓ 4" badge on the photo. */
  matched?: number;
  /** Its ingredient count, for "✓ 5 of 6 at home". */
  total?: number;
}

export interface PickHeroCardProps {
  pick: PickHero | null;
  loading?: boolean;
  /** A fresh pick is on its way: Next shows a spinner and ignores taps. */
  nextLoading?: boolean;
  /** Premium: Next asks for a fresh pick. Others: quiet lock. */
  nextLocked: boolean;
  /** Recipe nutrition is Standard (`recipes.nutrition`); below it the meta line has no kcal. */
  showKcal?: boolean;
  onCook: () => void;
  onNext: () => void;
  testID?: string;
}

export const PickHeroCard: React.FC<PickHeroCardProps> = ({ pick, loading = false, nextLoading = false, nextLocked, showKcal = true, onCook, onNext, testID = 'pick-hero' }) => {
  const { t } = useTranslation();

  const meta = pick
    ? heroMetaParts({
        minutes: pick.minutes ? t('recipesV2.hero.minutes', { count: pick.minutes }) : null,
        kcal: !showKcal ? null : pick.kcalPer100g ? `${pick.kcalPer100g} ${t('recipeDetailScreen.units.kcalPer100g')}` : pick.kcal ? t('recipesV2.hero.kcal', { count: pick.kcal }) : null,
        expiring: pick.expiringUsed ? t('recipesV2.hero.expiring', { count: pick.expiringUsed }) : null,
      })
    : '';

  // Board M1 (17 Nov 2026): one full-bleed photo, "✓ 5 at home" on it, the
  // teal eyebrow, the dish in large type, Cook and Another idea in glass.
  return (
    <View testID={testID} style={styles.wrap}>
      <View style={styles.card}>
        {/* Always a recipe photo (Mariia, 15 Oct): while the rail loads, or
            when it has nothing, one of our bundled library photos. */}
        <Image source={pick?.image ?? BASE_RECIPE_PHOTO} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID={`${testID}-photo`} />
        <LinearGradient colors={['rgba(11,12,12,0.05)', 'rgba(11,12,12,0.35)', 'rgba(11,12,12,0.92)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
        {pick?.matched ? (
          <View style={styles.badge} accessibilityLabel={t('recipesV2.for_you.badge_ready', { count: pick.matched })} testID={`${testID}-badge`}>
            <Ionicons name="checkmark" size={12} color="#5ED6CB" style={styles.badgeIcon} />
            <Text style={styles.badgeText}>{pick.total ? t('recipeV3.of_at_home', { have: pick.matched, count: pick.total }) : String(pick.matched)}</Text>
          </View>
        ) : null}
        <View style={styles.body}>
          <Text style={styles.eyebrow}>{t('recipeV3.pick').toUpperCase()}</Text>
          {pick ? (
            <>
              <FitText style={styles.title} numberOfLines={2} testID={`${testID}-title`}>
                {cardTitle(pick.title)}
              </FitText>
              {meta ? <Text style={styles.meta}>{meta}</Text> : null}
            </>
          ) : (
            <Text style={styles.meta} testID={`${testID}-empty`}>
              {loading ? t('recipesV2.hero.loading') : t('recipesV2.hero.empty')}
            </Text>
          )}
          <View style={styles.actions}>
            <Button title={t('recipesV2.hero.cook')} onPress={onCook} size="small" disabled={!pick} style={styles.cook} />
            <TouchableOpacity
              onPress={onNext}
              disabled={nextLoading}
              style={styles.next}
              accessibilityRole="button"
              accessibilityLabel={t('recipesV2.hero.next')}
              testID={`${testID}-next`}
            >
              {nextLoading ? (
                <ActivityIndicator size="small" color="#5ED6CB" testID={`${testID}-next-spinner`} />
              ) : (
                <>
                  <Text style={styles.nextText}>{t('recipeV3.another')}</Text>
                  {nextLocked ? <Text style={styles.lock}>{t('recipesV2.hero.locked')}</Text> : null}
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
        <TourAnchor id="recipes.heroPick" />
      </View>
    </View>
  );
};

// Compact (Mariia, 8 Oct: the hero took more than half the page and pushed the
// "For you" cards under the tab bar; then "a little bigger" so the rail ends the
// first screen; photo "a little bigger" again): 116 pt photo, 28 pt Holo, 12 pt body padding, small Cook button,
// 40 pt Next. Same frame, radii, colours and type.
const styles = StyleSheet.create({
  wrap: { marginBottom: 20 },
  card: { height: 360, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: '#151918', justifyContent: 'flex-end' },
  badge: { position: 'absolute', top: 16, left: 16, flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: 'rgba(11,12,12,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  badgeIcon: { marginRight: 4 },
  badgeText: { fontSize: 12, fontWeight: '600', color: '#F4F2EC' },
  body: { padding: 20 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, color: '#5ED6CB' },
  title: { fontSize: 25, fontWeight: '600', letterSpacing: -0.5, lineHeight: 30, color: '#F4F2EC', marginTop: 8 },
  meta: { fontSize: 13, color: 'rgba(244,242,236,0.75)', marginTop: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  cook: { minWidth: 96 },
  next: { minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  nextText: { fontSize: 15, fontWeight: '500', color: '#F4F2EC' },
  lock: { fontSize: 10, color: 'rgba(244,242,236,0.55)' },
});
