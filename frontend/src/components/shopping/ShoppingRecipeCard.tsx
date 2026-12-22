/**
 * By recipe (reference `shopping/02-by-recipe.jpg`): photo, recipe name, day
 * and how many lines are still open, then the rows. "Select all" ticks this
 * recipe's lines with the same selection the checkboxes use (Mariia, 9 Oct).
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
// 3 Dec 2026: expo-image — disk-cached and decoded off the main thread (Android scroll).
import { Image } from 'expo-image';
import { FitText } from '@/components/ui/FitText';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export interface ShoppingRecipeCardProps {
  title: string;
  subline?: string | null;
  imageUrl?: string | null;
  /** Shown in the tile when there is no photo. */
  emoji?: string;
  onTitlePress?: () => void;
  selectLabel?: string | null;
  allSelected?: boolean;
  onSelectAll?: () => void;
  children: React.ReactNode;
  testID?: string;
}

export const ShoppingRecipeCard: React.FC<ShoppingRecipeCardProps> = ({ title, subline, imageUrl, emoji = '🍽️', onTitlePress, selectLabel, allSelected = false, onSelectAll, children, testID }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <Card style={styles.card} padding={14}>
      <View testID={testID}>
        <View style={styles.head}>
          <TouchableOpacity onPress={onTitlePress} disabled={!onTitlePress} activeOpacity={0.75} style={styles.headMain} accessibilityRole={onTitlePress ? 'link' : undefined}>
            <View style={[styles.photo, { backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)', borderColor: colors.cardBorder }]}>
              {imageUrl ? <Image cachePolicy="memory-disk" source={{ uri: imageUrl }} style={styles.photoImg} /> : <HoloEmoji emoji={emoji} size={26} />}
            </View>
            <View style={styles.headText}>
              <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {title}
              </FitText>
              {subline ? <Text style={[styles.subline, { color: colors.textTertiary }]}>{subline}</Text> : null}
            </View>
          </TouchableOpacity>
          {selectLabel && onSelectAll ? (
            <TouchableOpacity
              onPress={onSelectAll}
              accessibilityRole="button"
              accessibilityState={{ selected: allSelected }}
              style={[styles.select, allSelected ? { backgroundColor: 'transparent', borderColor: colors.cardBorder, borderWidth: 1 } : { backgroundColor: colors.deepTurquoise }]}
              testID={testID ? `${testID}-select-all` : undefined}
            >
              <Text style={[styles.selectText, { color: allSelected ? colors.text : colors.luxuryBlack }]}>{selectLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {children}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  headMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  photo: { width: 52, height: 52, borderRadius: 11, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  photoImg: { width: '100%', height: '100%' },
  headText: { flex: 1 },
  title: { ...textStyles.cardTitle },
  subline: { ...textStyles.caption, marginTop: 2 },
  select: { height: 30, borderRadius: borderRadius.round, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
  selectText: { ...textStyles.action },
});
