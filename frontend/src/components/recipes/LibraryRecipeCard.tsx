/**
 * "All recipes" card (8 Oct, Mariia): the library shows two recipes per row,
 * each card built like a "For you today" card — photo on top, a badge on the
 * photo, the title and one meta line ("11 min · 85 Kcal/100g"). The badge says
 * how much of the recipe is already in the fridge ("4 ready", "all in fridge"),
 * the same badge the rail shows. The heart and the calendar stay on the
 * photo so favourites and the meal plan keep working from the list.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { getThumbnailImageUrl, resolveImageUrl } from '@/services/api';
import { NoPhoto } from './NoPhoto';
import { borderRadius, spacing, textStyles } from '@/theme';
import { cardTitle } from '@/utils/recipeTitle';

export interface LibraryRecipeCardProps {
  id: string;
  title: string;
  imageUrl?: string | null;
  /** Ingredients the fridge covers, and the recipe's total (the recipe page's engine). */
  have: number;
  total: number;
  /** Already formatted: cook time, kcal per 100 g when the plan shows it. */
  meta: string;
  favorite: boolean;
  planned: boolean;
  /** First card gets the image fetched eagerly and hosts the tour anchors. */
  first?: boolean;
  onPress: () => void;
  onFavorite: () => void;
  onPlan: () => void;
  /** Tour anchors rendered by the screen (the card itself knows nothing about the tour). */
  anchors?: { card?: React.ReactNode; plan?: React.ReactNode };
  testID?: string;
}

export const LibraryRecipeCard: React.FC<LibraryRecipeCardProps> = React.memo(({ id, title, imageUrl, have, total, meta, favorite, planned, first = false, onPress, onFavorite, onPlan, anchors, testID = `library-card-${id}` }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  // A photo whose pre-made small size is missing falls back to the original (27 Nov 2026).
  const [step, setStep] = React.useState<0 | 1 | 2>(0);
  React.useEffect(() => setStep(0), [imageUrl]);

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" testID={testID} style={styles.card}>
      {anchors?.card}
      <View style={[styles.imageWrap, { backgroundColor: colors.surface }]}>
        {imageUrl && step < 2 ? (
          <Image source={{ uri: step === 0 ? getThumbnailImageUrl(imageUrl) : resolveImageUrl(imageUrl) }} style={styles.image} contentFit="cover" cachePolicy="memory-disk" recyclingKey={`${id}-${imageUrl}-${step}`} transition={50} priority={first ? 'high' : 'normal'} onError={() => setStep((n) => (n < 2 ? ((n + 1) as 1 | 2) : n))} />
        ) : (
          <NoPhoto />
        )}
        {/* Board M2: the photo alone; at home / to buy is in the line under the name,
            the heart and the plan live on the recipe page. */}
        {anchors?.plan}
      </View>
      <View style={styles.body}>
        {/* Recipe names are content, not labels: a long German title made
            FitText shrink to 75% and still end in "…" (13 Oct, "title too
            small"). Full size, two lines, ellipsis — as FitText's own note says. */}
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
          {cardTitle(title)}
        </Text>
        {meta ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1} testID={`${testID}-meta`}>
            {meta}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

// Board M2 (17 Nov 2026): no frame, the photo carries the card; the name and
// "22 min · 486 kcal" sit under it. Quiet glass badge and buttons on the photo.
const styles = StyleSheet.create({
  card: { width: '48%' },
  imageWrap: { aspectRatio: 1.18, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: 'rgba(11,12,12,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  badgeIcon: { marginRight: 3 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  iconButton: { position: 'absolute', top: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(11,12,12,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  favoriteButton: { right: 10 },
  planButton: { right: 46 },
  body: { paddingTop: 10, paddingHorizontal: 2 },
  name: { fontSize: 15, fontWeight: '500', lineHeight: 20 },
  meta: { fontSize: 12, marginTop: 3 },
});
