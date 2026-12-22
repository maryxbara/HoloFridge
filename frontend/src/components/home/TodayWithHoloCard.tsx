/**
 * Today with Holo, H5 (Dec 2026): three cards in the Rituals card's photo-tile
 * style. One item to use first (the soonest ending), one recipe that uses it
 * (the fridge-ranked library on the device, `rescueIdea`, no AI) and the next
 * short Academy lesson. Rules only, every plan. The cross hides it until the
 * app is opened again, like the rituals card it stands in for on days with
 * something ending.
 */

import { HoloEmoji } from '@/components/ui/HoloEmoji';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { FitText } from '@/components/ui/FitText';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame } from '@/widgets/WidgetFrame';
import { BASE_RECIPE_PHOTOS } from '@/widgets/baseRecipePhotos';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { ForYouItem } from '@/recipes/rotation';
import { daysLeft, rescueItems } from '@/rescue/mission';
import { translateProductName } from '@/utils/productNameTranslation';
import { isSharedProductId } from '@/utils/productPermissions';
import { RESCUE_WINDOW_DAYS } from '@/savings/savings';

const PHOTO = 72;
const LESSON_PHOTO: ImageSourcePropType = require('@/assets/academy/tasks/cover_balanced_plate.jpg');

/** The item to use first: the soonest own item ending within the rescue window, else within RESCUE_WINDOW_DAYS (savings). */
export function firstToUse(items: readonly InventoryItem[], now: Date = new Date()): InventoryItem | null {
  const soon = rescueItems(items, now);
  if (soon.length) return soon[0];
  let best: { item: InventoryItem; days: number } | null = null;
  for (const item of items) {
    if (item.location === 'freezer' || !(Number(item.quantity) > 0) || isSharedProductId(item.id)) continue;
    const days = daysLeft(item.expiration_date, now);
    if (days === null || days < 0 || days > RESCUE_WINDOW_DAYS) continue;
    if (!best || days < best.days) best = { item, days };
  }
  return best?.item ?? null;
}

export interface TodayLesson {
  /** "Day 4 of 21." or "Basics. Lesson 2 of 6." */
  line: string;
  onPress: () => void;
}

export interface TodayWithHoloCardProps {
  item: InventoryItem;
  idea: ForYouItem | null;
  lesson: TodayLesson | null;
  onItem: () => void;
  onRecipe: () => void;
  onHide?: () => void;
  testID?: string;
}

interface Tile {
  key: 'item' | 'recipe' | 'lesson';
  tag: string;
  label: string;
  state: string;
  photo: ImageSourcePropType | { uri: string } | null;
  emoji?: string | null;
  onPress: () => void;
}

export const TodayWithHoloCard: React.FC<TodayWithHoloCardProps> = ({ item, idea, lesson, onItem, onRecipe, onHide, testID = 'home-today' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  let name = item.name;
  try {
    name = translateProductName(item.name);
  } catch {}
  const days = daysLeft(item.expiration_date) ?? 0;
  const ends = days <= 0 ? t('home.today_holo.ends_today') : days === 1 ? t('home.today_holo.ends_tomorrow') : t('home.today_holo.ends_in', { count: days });

  const tiles: Tile[] = [
    { key: 'item', tag: t('home.today_holo.tag_item'), label: name, state: ends, photo: null, emoji: item.emoji, onPress: onItem },
    {
      key: 'recipe',
      tag: t('home.today_holo.tag_recipe'),
      label: idea ? idea.title : t('home.today_holo.recipe_find', { item: name }),
      state: idea?.minutes ? t('rescue.idea.minutes', { count: idea.minutes }) : t('home.today_holo.recipe_uses'),
      photo: idea?.image_url ? { uri: idea.image_url } : BASE_RECIPE_PHOTOS.dinner,
      onPress: onRecipe,
    },
    ...(lesson
      ? [{ key: 'lesson' as const, tag: t('home.today_holo.tag_lesson'), label: lesson.line.replace(/\.$/, ''), state: t('home.today_holo.lesson_short'), photo: LESSON_PHOTO, onPress: lesson.onPress }]
      : []),
  ];

  const hide = onHide ? (
    <TouchableOpacity onPress={onHide} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('home.rituals.hide')} style={styles.hide} testID={`${testID}-hide`}>
      <Ionicons name="close" size={18} color={colors.textTertiary} />
    </TouchableOpacity>
  ) : undefined;
  const tileColors = { backgroundColor: isLight ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.04)', borderColor: colors.cardBorder };

  return (
    <WidgetFrame title={t('home.rituals.title')} size="large" status="data" headerRight={hide} testID={testID}>
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <TouchableOpacity
            key={tile.key}
            onPress={tile.onPress}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${tile.tag}, ${tile.label}, ${tile.state}`}
            style={[styles.tile, tileColors]}
            testID={`${testID}-${tile.key}`}
          >
            <View style={[styles.photoWrap, !tile.photo && { backgroundColor: `${colors.deepTurquoise}14` }]}>
              {tile.photo ? (
                <Image source={tile.photo} style={styles.photo} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors />
              ) : (
                <View style={styles.emojiWrap}>
                  {tile.emoji ? <HoloEmoji {...(tile.emoji.startsWith('emoji_') ? { id: tile.emoji } : { emoji: tile.emoji })} name={tile.label} size={52} /> : <Ionicons name="leaf-outline" size={26} color={colors.deepTurquoise} />}
                </View>
              )}
              <View style={[styles.tag, { backgroundColor: colors.card }]}>
                <Text style={[styles.tagText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                  {tile.tag.toUpperCase()}
                </Text>
              </View>
            </View>
            <View style={styles.tileBody}>
              <Text style={[styles.label, { color: colors.text }]} numberOfLines={3}>
                {tile.label}
              </Text>
              <FitText style={[styles.state, { color: tile.key === 'item' ? colors.deepTurquoise : colors.textTertiary }]} numberOfLines={2}>
                {tile.state}
              </FitText>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  hide: { marginLeft: spacing.sm },
  tiles: { flexDirection: 'row', columnGap: spacing.sm },
  tile: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: borderRadius.medium, overflow: 'hidden' },
  photoWrap: { height: PHOTO },
  photo: StyleSheet.absoluteFill,
  emojiWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 30 },
  tag: { position: 'absolute', top: spacing.xs, left: spacing.xs, borderRadius: borderRadius.round, paddingHorizontal: spacing.xs + 2, paddingVertical: 1, maxWidth: '86%' },
  tagText: { ...textStyles.micro, fontWeight: '600', letterSpacing: 0.4 },
  tileBody: { padding: spacing.sm },
  label: { ...textStyles.caption, fontWeight: '700' },
  state: { ...textStyles.micro, marginTop: spacing.xs },
});
