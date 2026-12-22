/**
 * ProductShelfCard
 *
 * One product as it appears standing on a shelf: emoji, name beneath it, an
 * expiry status dot, and a utensils badge that adds the product to the cook
 * selection. Lifted out of `CategoryItemsScreen` unchanged so Home's search
 * results are the same card rather than a fifth hand-rolled variant — every
 * value here is that screen's, moved not rewritten.
 *
 * Memoized because a shelf re-renders whenever selection or delete mode changes
 * anywhere on the screen, and only the touched cards actually differ. Every
 * prop is a primitive or an identity the caller keeps stable, so the comparison
 * is worth its cost — which is also why `colors` is passed in rather than read
 * from the theme hook here.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { StaggeredItem } from '@/components/animations/StaggeredItem';
import { PressableScale } from '@/components/animations/PressableScale';
import { TourAnchor } from '@/features/tour';
import { spacing, textStyles } from '@/theme';
import type { InventoryItem } from '@/store/useInventoryStore';

interface ProductShelfCardProps {
  item: InventoryItem;
  /** Position in the whole list, not the shelf — the stagger is capped globally. */
  cardIndex: number;
  /** Set on the one card a guided tour step points at. */
  tourAnchorId?: string;
  isSelected: boolean;
  isSelectedForDelete: boolean;
  showJustAdded: boolean;
  showUseForRecipe: boolean;
  displayName: string;
  ownerLabel?: string;
  quantityLabel: string | null;
  productIcon: string;
  emojiFallbackName?: string;
  statusColor: string;
  justAddedLabel: string;
  colors: any;
  onPress: (item: InventoryItem) => void;
  onLongPress: (item: InventoryItem) => void;
  onUseForRecipe: (item: InventoryItem) => void;
}

export const ProductShelfCard = React.memo<ProductShelfCardProps>(({
  item,
  cardIndex,
  tourAnchorId,
  isSelected,
  isSelectedForDelete,
  showJustAdded,
  showUseForRecipe,
  displayName,
  ownerLabel,
  quantityLabel,
  productIcon,
  emojiFallbackName,
  statusColor,
  justAddedLabel,
  colors,
  onPress,
  onLongPress,
  onUseForRecipe,
}) => (
  <StaggeredItem index={cardIndex} style={styles.itemButton}>
    <PressableScale
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress(item)}
      delayLongPress={400}
    >
      <Card
        style={[
          styles.itemCard,
          isSelected && {
            borderWidth: 2,
            borderColor: colors.deepTurquoise,
            shadowColor: colors.deepTurquoise,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.5,
            shadowRadius: 8,
            elevation: 8,
          },
          isSelectedForDelete && {
            borderWidth: 2,
            borderColor: colors.critical,
            shadowColor: colors.critical,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.5,
            shadowRadius: 8,
            elevation: 8,
          },
          showJustAdded && !isSelected && !isSelectedForDelete && {
            borderWidth: 1.5,
            borderColor: colors.fresh,
            backgroundColor: colors.fresh + (colors.scheme === 'light' ? '12' : '1F'),
            shadowColor: colors.fresh,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.6,
            shadowRadius: 12,
            elevation: 10,
          },
        ]}
        padding={spacing.xs}
      >
        {tourAnchorId && <TourAnchor id={tourAnchorId} />}
        <View style={styles.itemIconContainer}>
          <HoloEmoji emoji={productIcon} name={emojiFallbackName} size={52} />
          {/* S0 / B1.3 (mockup approved 7 Oct): frozen items keep their product
              emoji and carry a small snowflake instead of turning into an ice cube. */}
          {item.location === 'freezer' && (
            <View style={[styles.frozenBadge, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="product-frozen-badge">
              <HoloEmoji emoji="❄️" size={11} />
            </View>
          )}
          {isSelectedForDelete && (
            <View style={[styles.selectedBadge, { backgroundColor: 'rgba(255, 255, 255, 0.9)' }]}>
              <Ionicons name="checkmark-circle" size={16} color={colors.critical} />
            </View>
          )}
          {isSelected && (
            <View style={styles.selectedBadge}>
              <Ionicons name="checkmark-circle" size={16} color={colors.deepTurquoise} />
            </View>
          )}
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
        </View>
        <FitText style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
          {displayName}
        </FitText>
        {showJustAdded && (
          <View style={[styles.justAddedChip, { backgroundColor: colors.fresh, shadowColor: colors.fresh }]}>
            <Ionicons name="sparkles" size={9} color="#FFFFFF" style={styles.justAddedChipIcon} />
            <Text
              style={styles.justAddedChipText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {justAddedLabel}
            </Text>
          </View>
        )}
        {ownerLabel && (
          <Text style={[styles.ownerName, { color: colors.deepTurquoise }]} numberOfLines={1}>
            {ownerLabel}
          </Text>
        )}
        {quantityLabel && (
          <View style={styles.justUsedMeta}>
            <Text style={[styles.justUsedQty, { color: colors.textSecondary }]} numberOfLines={1}>
              {quantityLabel}
            </Text>
          </View>
        )}
        {showUseForRecipe && (
          <PressableScale
            onPress={(e) => {
              e.stopPropagation();
              onUseForRecipe(item);
            }}
            style={[
              styles.useForRecipeButton,
              {
                backgroundColor: colors.scheme === 'dark'
                  ? 'rgba(40, 50, 55, 0.65)'
                  : 'rgba(13, 148, 136, 0.12)',
                borderWidth: 1,
                borderColor: colors.scheme === 'dark'
                  ? 'rgba(50, 192, 181, 0.5)'
                  : 'rgba(13, 148, 136, 0.15)',
              },
            ]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name="restaurant-outline"
              size={16}
              color={colors.scheme === 'dark' ? colors.glowTurquoise : colors.deepTurquoise}
            />
          </PressableScale>
        )}
      </Card>
    </PressableScale>
  </StaggeredItem>
));

ProductShelfCard.displayName = 'ProductShelfCard';

const styles = StyleSheet.create({
  itemButton: {
    flex: 1,
    minWidth: 0,
    alignItems: 'stretch',
  },
  itemCard: {
    borderRadius: 16,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  itemIconContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
    height: 40,
    width: '100%',
  },
  itemName: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: spacing.xs / 2,
    width: '100%',
    overflow: 'hidden',
  },
  justAddedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'center',
    maxWidth: '100%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    // Soft green glow to make freshly-added products feel premium + alive.
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 8,
  },
  justAddedChipIcon: {
    marginRight: 3,
  },
  justAddedChipText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  justUsedMeta: {
    alignItems: 'center',
    marginTop: 1,
  },
  justUsedQty: {
    ...textStyles.caption,
    fontSize: 9,
    fontWeight: '500',
    textAlign: 'center',
  },
  ownerName: {
    ...textStyles.caption,
    fontSize: 9,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 1,
    width: '100%',
  },
  selectedBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frozenBadge: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  useForRecipeButton: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

/**
 * The card's own slot width, exported so a caller padding a short shelf out to a
 * full row uses the same measurement the card does.
 */
export const productShelfCardStyles = { itemButton: styles.itemButton };

export default ProductShelfCard;
