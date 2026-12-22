/**
 * Home's Tonight card (14 Dec 2026, Mariia: "make it" — the lux proposal on the canvas).
 * The first dish Cook now would show, as a photo card: TONIGHT, the dish in serif,
 * "25 min · 1 to get", Cook this and Another one. A family member's pick for today
 * comes first. Before the day's dishes have loaded it is the quiet "What do I cook
 * now?" row. Rules only, no AI, every plan. Shown once the fridge has something in
 * it; an empty fridge has QuickFridgeCard instead.
 */

import { HOME_GAP } from '@/theme/spacing';
import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { useFamilyTonight } from '@/recipes/familyTonight';
import { usePlannedDish } from '@/recipes/plannedDish';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { borderRadius, spacing, textStyles } from '@/theme';
import { LUX } from '@/components/lux/tokens';

/** The Academy's turquoise tint and border, kept local so Home does not load the lesson kit. */
const TURQUOISE_TINT = 'rgba(50, 192, 181, 0.10)';
const TURQUOISE_BORDER = 'rgba(50, 192, 181, 0.55)';
const HERO_H = 206;

export interface TonightDish {
  id: string;
  title: string;
  image: string | null;
  minutes: number | null;
  /** Products still to get; null for a family pick not in today's dishes. */
  toGet: number | null;
  /** First name of the family member who chose it; '' when unnamed. */
  by?: string;
}

/** Tonight's dish: the family's pick for today, else Cook now's first dish for the fridge as it is now. */
export function useTonightDish(): TonightDish | null {
  const names = useInventoryStore((s) => (s.items ?? []).filter((i) => Number(i.quantity) > 0).map((i) => i.name).filter(Boolean).join('|'));
  const pick = useFamilyTonight((s) => s.pick);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    try {
      const { onForYouChange } = require('@/recipes/rotation') as typeof import('@/recipes/rotation');
      return onForYouChange(() => setTick((n) => n + 1));
    } catch {
      return undefined;
    }
  }, []);
  return React.useMemo(() => {
    try {
      const rotation = require('@/recipes/rotation') as typeof import('@/recipes/rotation');
      const { tonightPick } = require('@/recipes/cookNow') as typeof import('@/recipes/cookNow');
      const { recipeTitle } = require('@/utils/recipeTitle') as typeof import('@/utils/recipeTitle');
      const { familyPickToday } = require('@/recipes/familyTonight') as typeof import('@/recipes/familyTonight');
      const pool = rotation.cachedForYouRecipes();
      const family = familyPickToday(pick);
      if (family) {
        const found = pool.find((r) => r.id === family.recipeId);
        return {
          id: family.recipeId,
          title: family.title,
          image: found?.image_url ?? null,
          minutes: found?.minutes ?? null,
          toGet: found ? Math.max(0, found.total - found.matched) : null,
          by: family.by ?? '',
        };
      }
      if (!names) return null;
      const dish = tonightPick(pool, (p) => rotation.cookableFromPool(p, names.split('|')));
      if (!dish) return null;
      return { id: dish.id, title: recipeTitle(dish.title), image: dish.image_url, minutes: dish.minutes, toGet: Math.max(0, dish.total - dish.matched) };
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names, pick, tick]);
}

function photoSource(dish: TonightDish) {
  try {
    if (dish.image) {
      const { getCoverThumbnailImageUrl } = require('@/services/api') as typeof import('@/services/api');
      return { uri: getCoverThumbnailImageUrl(dish.image, 720, HERO_H * 2) };
    }
    const { getHoloChefImage } = require('@/utils/holoChefImages') as typeof import('@/utils/holoChefImages');
    return getHoloChefImage(dish.id);
  } catch {
    return null;
  }
}

export const CookNowButton: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const hasFood = useInventoryStore((s) => (s.items ?? []).some((i) => Number(i.quantity) > 0));
  const household = useUserStore((s) => s.settings?.defaultServings);
  // A family member's pick for tonight is read on Home too, so the Tonight widget follows it.
  const focused = useSafeIsFocused();
  React.useEffect(() => {
    if (focused) void useFamilyTonight.getState().load();
  }, [focused]);
  const dish = useTonightDish();
  if (!hasFood && !dish) return null;

  const another = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    navigation.navigate('CookNow');
  };

  if (!dish) {
    return (
      <TouchableOpacity
        onPress={another}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t('home.cookNow.title')}
        testID="home-cook-now"
        style={[styles.wrap, { backgroundColor: colors.card, borderColor: TURQUOISE_BORDER }]}
      >
        <View style={[styles.icon, { backgroundColor: TURQUOISE_TINT }]}>
          <Ionicons name="restaurant-outline" size={20} color={colors.deepTurquoise} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{t('home.cookNow.title')}</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1}>{t('home.cookNow.sub')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.deepTurquoise} />
      </TouchableOpacity>
    );
  }

  const family = dish.by !== undefined;
  const cook = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    usePlannedDish.getState().plan(dish.id, dish.title);
    if (!family) void useFamilyTonight.getState().share(dish.id, dish.title);
    navigation.navigate('RecipeDetail', household && household > 0 ? { recipeId: dish.id, targetServings: household } : { recipeId: dish.id });
  };
  const meta = [
    dish.minutes ? t('rescue.idea.minutes', { count: dish.minutes }) : null,
    dish.toGet === null ? null : dish.toGet === 0 ? t('cookNow.all_in') : t('cookNow.to_get', { count: dish.toGet }),
  ]
    .filter(Boolean)
    .join(' · ');
  const lead = family ? (dish.by ? t('cookNow.widget_family', { name: dish.by }) : t('cookNow.widget_family_noname')) : null;
  const source = photoSource(dish);

  return (
    <Pressable
      onPress={cook}
      accessibilityRole="button"
      accessibilityLabel={[t('cookNow.widget_eyebrow'), dish.title, meta, lead].filter(Boolean).join(', ')}
      testID="home-cook-now"
      style={styles.hero}
    >
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} accessible={false} accessibilityIgnoresInvertColors /> : null}
      <LinearGradient
        colors={['rgba(10,10,10,0.94)', 'rgba(10,10,10,0.72)', 'rgba(10,10,10,0.05)']}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.heroBody}>
        <Text style={styles.eyebrow} numberOfLines={1}>
          {t('cookNow.widget_eyebrow').toUpperCase()}
        </Text>
        <Text style={styles.dish} numberOfLines={2} testID="home-tonight-title">
          {dish.title}
        </Text>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        {lead ? (
          <Text style={styles.lead} numberOfLines={1}>
            {lead}
          </Text>
        ) : null}
        <View style={styles.flex} />
        <View style={styles.actions}>
          <TouchableOpacity onPress={cook} accessibilityRole="button" style={styles.cook} testID="home-tonight-cook">
            <Text style={styles.cookText} numberOfLines={1}>
              {t('cookNow.cook')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={another} accessibilityRole="button" style={styles.another} testID="home-tonight-another">
            <Text style={styles.anotherText} numberOfLines={1}>
              {t('cookNow.another')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large, paddingVertical: spacing.base, paddingHorizontal: spacing.base, marginBottom: HOME_GAP },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  copy: { flex: 1, marginRight: spacing.sm },
  title: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: 2 },
  hero: {
    height: HERO_H,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(217,192,138,0.35)',
    backgroundColor: '#14110E',
    marginBottom: HOME_GAP,
  },
  heroBody: { flex: 1, padding: 20, paddingRight: '32%' },
  eyebrow: { color: LUX.gold, fontSize: 10, letterSpacing: 2.2, fontWeight: '600' },
  dish: { color: LUX.ink, fontSize: 24, lineHeight: 29, fontWeight: '700', letterSpacing: -0.4, marginTop: 8 },
  meta: { color: 'rgba(244,242,236,0.68)', fontSize: 12, marginTop: 8 },
  lead: { color: LUX.goldSoft, fontSize: 12, marginTop: 3 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cook: { height: 36, paddingHorizontal: 18, borderRadius: 18, backgroundColor: LUX.teal, justifyContent: 'center' },
  cookText: { color: '#06110F', fontSize: 13, fontWeight: '600' },
  another: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(244,242,236,0.24)', backgroundColor: 'rgba(10,10,10,0.35)', justifyContent: 'center' },
  anotherText: { color: LUX.ink, fontSize: 13 },
});
