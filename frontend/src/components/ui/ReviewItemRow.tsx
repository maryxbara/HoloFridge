/**
 * ReviewItemRow
 *
 * The one compact row every "review the products before they land in the fridge"
 * surface renders: emoji, name, and a line of read-only chips for quantity,
 * storage location and expiry, with a chevron into the per-item editor and a "×"
 * that drops the product from the batch.
 *
 * It is read-only on purpose. A review list is for confirming a batch, so the
 * fields belong in the editor the chevron opens — spelling every one of them out
 * inline turns three products into a wall of chips and steppers.
 *
 * Lifted out of `AddToFridgeFromShoppingScreen` unchanged (same markup, same
 * metrics, same colours) so the shopping-list transfer and the manual-add review
 * cannot drift apart. Anything visual belongs here and nowhere else.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ExpiryRemovableBadge } from '@/components/ui/ExpiryRemovableBadge';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

const LOCATION_TRANSLATION_KEYS: Record<string, string> = {
  'fridge': 'inventory.locations.fridge',
  'freezer': 'inventory.locations.freezer',
  'pantry': 'inventory.locations.pantry',
  'longTerm': 'inventory.locations.longTerm',
};

const getLocationEmoji = (location: string | undefined): string => {
  switch (location) {
    case 'freezer': return '❄️';
    case 'pantry': return '🗄️';
    case 'longTerm': return '📦';
    default: return '🧊';
  }
};

interface ReviewItemRowProps {
  /** Resolved product icon — a Holo asset id or a Unicode emoji. */
  emoji: string;
  /** The row's label, already translated. */
  name: string;
  /**
   * `HoloEmoji`'s per-product asset hint, in the catalog language. Only needed
   * when `emoji` is a bare Unicode glyph and a dedicated Holo asset for this
   * product should win over it; leave unset when `emoji` is already resolved.
   */
  emojiName?: string;
  /** Already formatted for the user's measurement system, e.g. "1 pcs". */
  quantityLabel: string;
  /** Storage location the product will land on; drives the chip icon and label. */
  location: string | undefined;
  /** Formatted date, e.g. "29 Aug". Null when the product carries no expiry. */
  expiryLabel: string | null;
  /**
   * Offer the grey "Set expiry" chip when there is no date. False once the user
   * has removed the date for this product, so it does not immediately invite
   * them to put it back.
   */
  canSetExpiry: boolean;
  setExpiryLabel: string;
  removeExpiryAccessibilityLabel: string;
  /** Hairline under the row; the last row in a card leaves it off. */
  showDivider: boolean;
  /** Opens the per-item editor. */
  onPress: () => void;
  /** Drops the product from the batch. */
  onRemove: () => void;
  onPressExpiry: () => void;
  onRemoveExpiry: () => void;
}

export const ReviewItemRow: React.FC<ReviewItemRowProps> = ({
  emoji,
  name,
  emojiName,
  quantityLabel,
  location,
  expiryLabel,
  canSetExpiry,
  setExpiryLabel,
  removeExpiryAccessibilityLabel,
  showDivider,
  onPress,
  onRemove,
  onPressExpiry,
  onRemoveExpiry,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const chipBackground = isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)';

  // Some locales wrap these labels for the narrow editor chips; on one line the
  // break has to go.
  const loc = location || 'fridge';
  const locationLabel = LOCATION_TRANSLATION_KEYS[loc]
    ? t(LOCATION_TRANSLATION_KEYS[loc], loc).replace(/-\n/g, '').replace(/\n/g, ' ')
    : loc;

  return (
    <View
      style={[
        styles.itemRow,
        showDivider && {
          borderBottomWidth: 1,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <TouchableOpacity style={styles.itemContent} onPress={onPress} activeOpacity={0.7}>
        {/* Emoji */}
        <View
          style={[
            styles.itemIconContainer,
            {
              backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.08)',
              borderColor: colors.divider,
            },
          ]}
        >
          <HoloEmoji emoji={emoji} name={emojiName} size={36} />
        </View>

        {/* Content */}
        <View style={styles.itemDetails}>
          <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
            {name}
          </Text>

          {/* Tags */}
          <View style={styles.tagsRow}>
            {/* Quantity */}
            <View style={[styles.tag, { backgroundColor: colors.deepTurquoise + '15' }]}>
              <Text style={[styles.tagText, { color: colors.deepTurquoise }]}>
                {quantityLabel}
              </Text>
            </View>

            {/* Location */}
            <View style={[styles.tag, { backgroundColor: chipBackground }]}>
              <HoloEmoji emoji={getLocationEmoji(loc)} size={18} />
              <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                {locationLabel}
              </Text>
            </View>

            {/* Expiry Date - Tappable to open the date picker, with a small
                remove "×" attached to the badge that clears the expiry for
                THIS product only. */}
            {expiryLabel ? (
              <ExpiryRemovableBadge
                label={expiryLabel}
                onPress={onPressExpiry}
                onRemove={onRemoveExpiry}
                removeAccessibilityLabel={removeExpiryAccessibilityLabel}
              />
            ) : canSetExpiry ? (
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation();
                  onPressExpiry();
                }}
                style={[styles.tag, styles.expiryTag, { backgroundColor: chipBackground }]}
                activeOpacity={0.7}
              >
                <Ionicons name="calendar-outline" size={10} color={colors.textSecondary} />
                <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                  {setExpiryLabel}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Edit indicator */}
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      </TouchableOpacity>

      {/* Remove button */}
      <TouchableOpacity style={styles.removeButton} onPress={onRemove}>
        <Ionicons name="close" size={18} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  itemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 3,
  },
  tagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
  },
  // Grey "Set expiry" chip; the red date badge with its remove "×" is the
  // shared ExpiryRemovableBadge component.
  expiryTag: {
    borderWidth: 1,
    borderColor: 'transparent',
  },
  removeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
});

export default ReviewItemRow;
