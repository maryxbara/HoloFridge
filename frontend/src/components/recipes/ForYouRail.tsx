/**
 * Holo upgrade S17: "For you today" rail (C5, `recipes-for-your-goals.jpg`).
 * Two to four library recipes ranked by the server (`/api/recipes/for-you`),
 * each with a badge on the photo — "uses 2 expiring" / "all in fridge" / "4 ready" (what the
 * fridge already covers, Mariia 8 Oct; never a missing count) — and
 * a meta line with the cook time and kcal the recipe page shows ("24 min · 69 Kcal/100g").
 * Tapping opens the recipe and marks it seen.
 */

import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { railBadge, type ForYouItem, type ForYouState } from '@/recipes/rotation';
import { cardTitle } from '@/utils/recipeTitle';

export interface ForYouRailProps {
  state: ForYouState;
  onOpen: (item: ForYouItem) => void;
  onSeeAll?: () => void;
  /** Recipe nutrition is Standard (`recipes.nutrition`); below it the meta line has no kcal. */
  showKcal?: boolean;
  testID?: string;
}

export const ForYouRail: React.FC<ForYouRailProps> = ({ state, onOpen, onSeeAll, showKcal = true, testID = 'for-you' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;

  if (state.status === 'ready' && state.items.length === 0) return null;

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.textSecondary }]}>{t('recipesV2.for_you.title')}</Text>
        {onSeeAll ? (
          <TouchableOpacity onPress={onSeeAll} accessibilityRole="button" style={styles.seeAllBtn} testID={`${testID}-all`}>
            <Text style={[styles.seeAll, { color: colors.deepTurquoise }]}>{t('recipesV2.for_you.see_all')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {state.status === 'ready' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {state.items.map((item, idx) => {
            const badge = railBadge(item);
            // "✓ 4" = ingredients you already have (Mariia, 8 Oct: icon + number, every language);
            // the spoken form stays as the accessibility label. Expiring keeps its sentence.
            const badgeText = badge === 'expiring' ? t('recipesV2.for_you.badge_expiring', { count: item.expiring_used }) : String(item.matched);
            const badgeA11y = badge === 'expiring' ? badgeText : t('recipesV2.for_you.badge_ready', { count: item.matched });
            const meta = [
              item.minutes ? t('recipesV2.hero.minutes', { count: item.minutes }) : null,
              !showKcal
                ? null
                : item.kcal_per_100g
                  ? `${item.kcal_per_100g} ${t('recipeDetailScreen.units.kcalPer100g')}`
                  : item.kcal_per_serving
                    ? t('recipesV2.hero.kcal', { count: item.kcal_per_serving })
                    : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <TouchableOpacity
                key={item.recipe_key}
                onPress={() => onOpen(item)}
                activeOpacity={0.8}
                accessibilityRole="button"
                testID={`${testID}-item-${idx}`}
                style={styles.card}
              >
                <View style={[styles.imageWrap, { backgroundColor: colors.surface }]}>
                  {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.image} resizeMode="cover" accessibilityIgnoresInvertColors /> : <HoloEmoji emoji="🥘" size={44} />}
                  <View style={styles.badge} accessibilityLabel={badgeA11y} testID={`${testID}-badge-${idx}`}>
                    {badge !== 'expiring' ? <Ionicons name="checkmark" size={11} color="#5ED6CB" style={styles.badgeIcon} /> : null}
                    <Text style={[styles.badgeText, { color: '#F4F2EC' }]}>{badgeText}</Text>
                  </View>
                </View>
                <View style={styles.body}>
                  {/* Same card as the library: recipe names stay full size, two lines, ellipsis (13 Oct). */}
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
                    {cardTitle(item.title)}
                  </Text>
                  {meta ? (
                    <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1} testID={`${testID}-meta-${idx}`}>
                      {meta}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${testID}-${state.status}`}>
          {state.status === 'loading' ? t('recipesV2.for_you.loading') : t('recipesV2.for_you.failed')}
        </Text>
      )}
      <TourAnchor id="recipes.forYou" />
    </View>
  );
};

const CARD_W = 200;

const styles = StyleSheet.create({
  wrap: { marginBottom: 20 },
  // One rhythm for every section head on Recipes (18 Nov 2026): 44 tall, 4 to the content, 28 after the section.
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32, marginBottom: 8 },
  title: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase' },
  seeAllBtn: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.xs },
  seeAll: { fontSize: 13, fontWeight: '500' },
  row: { paddingRight: spacing.base },
  card: { width: CARD_W, marginRight: 14 },
  imageWrap: { height: 132, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: 'rgba(11,12,12,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  badgeIcon: { marginRight: 3 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  body: { paddingTop: 10, paddingHorizontal: 2 },
  name: { fontSize: 15, fontWeight: '500', lineHeight: 20 },
  meta: { fontSize: 12, marginTop: 3 },
});
