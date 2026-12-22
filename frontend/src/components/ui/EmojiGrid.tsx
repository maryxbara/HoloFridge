/**
 * EmojiGrid
 *
 * Virtualized, centered grid of Holo emojis used by the inline "Select Icon"
 * pickers. Replaces the previous non-virtualized `ScrollView` + `.map()` which
 * mounted the entire emoji set (hundreds of images) at once, causing scroll
 * jank and freezing the parent screen (RN keeps Modal children mounted even
 * while hidden). A FlatList renders only the visible rows.
 *
 * The layout matches the existing pickers: fixed-size touch cells laid out in
 * centered rows with uniform spacing.
 */

import React, { useCallback } from 'react';
import {
  FlatList,
  TouchableOpacity,
  Dimensions,
  Platform,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';

import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { spacing } from '@/theme';

interface EmojiGridProps {
  emojis: string[];
  selectedEmoji?: string | null;
  onSelect: (emoji: string) => void;
  /** Rendered emoji size (px). Preserves each picker's original sizing. */
  emojiSize?: number;
  /** Touch-cell size (px). */
  cellSize?: number;
  /** Background applied to the selected cell. */
  highlightColor?: string;
  /** Optional base style for every cell (e.g. bordered chips). */
  itemBaseStyle?: StyleProp<ViewStyle>;
  /** Optional style applied to the selected cell (overrides highlightColor). */
  selectedItemStyle?: StyleProp<ViewStyle>;
  /** Container style. Defaults to a 300px-tall scroll area. */
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  showsVerticalScrollIndicator?: boolean;
}

export const EmojiGrid: React.FC<EmojiGridProps> = ({
  emojis,
  selectedEmoji,
  onSelect,
  emojiSize = 44,
  cellSize = 48,
  highlightColor,
  itemBaseStyle,
  selectedItemStyle,
  style,
  contentContainerStyle,
  showsVerticalScrollIndicator = false,
}) => {
  const windowWidth = Dimensions.get('window').width;
  const cellFootprint = cellSize + spacing.xs;
  const numColumns = Math.max(
    1,
    Math.floor((windowWidth - spacing.md * 2 + spacing.xs) / cellFootprint)
  );

  const renderItem = useCallback(
    ({ item }: { item: string }) => {
      const isSelected = item === selectedEmoji;
      return (
        <TouchableOpacity
          onPress={() => onSelect(item)}
          style={[
            styles.cell,
            { width: cellSize, height: cellSize },
            itemBaseStyle,
            isSelected &&
              (selectedItemStyle ??
                (highlightColor ? { backgroundColor: highlightColor } : undefined)),
          ]}
        >
          <HoloEmoji emoji={item} size={emojiSize} />
        </TouchableOpacity>
      );
    },
    [selectedEmoji, onSelect, cellSize, emojiSize, itemBaseStyle, selectedItemStyle, highlightColor]
  );

  return (
    <FlatList
      data={emojis}
      key={`emoji-grid-${numColumns}`}
      keyExtractor={(item, index) => `${item}-${index}`}
      renderItem={renderItem}
      numColumns={numColumns}
      style={style ?? styles.defaultContainer}
      columnWrapperStyle={numColumns > 1 ? styles.row : undefined}
      contentContainerStyle={[styles.content, contentContainerStyle]}
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      initialNumToRender={numColumns * 6}
      maxToRenderPerBatch={numColumns * 4}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      keyboardShouldPersistTaps="handled"
    />
  );
};

const styles = StyleSheet.create({
  defaultContainer: {
    maxHeight: 300,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    paddingBottom: spacing.xl,
  },
  row: {
    justifyContent: 'center',
    gap: spacing.xs,
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    marginVertical: spacing.xs / 2,
  },
});
