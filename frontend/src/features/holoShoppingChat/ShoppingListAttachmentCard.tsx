/**
 * ShoppingListAttachmentCard — the "SHOPPING LIST ATTACHED" card.
 *
 * Mirrors the RecipeAttachmentCard from the recipe-scoped Holo chat
 * (accent variant) so the shopping chat is pixel-consistent with it: same
 * surfaces, borders, radii and chevron behaviour. Only the content differs —
 * a cart glyph instead of the recipe thumbnail, and the current shopping list
 * summary instead of the recipe title.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';

interface ShoppingListAttachmentCardProps {
  /** Summary line, e.g. "4 items · est. $2.00". */
  title: string;
  /** Whether the full list view is currently expanded (chevron flips). */
  expanded: boolean;
  /** Tapping the chevron toggles the expanded state. */
  onToggleExpand: () => void;
}

export const ShoppingListAttachmentCard: React.FC<ShoppingListAttachmentCardProps> = ({
  title,
  expanded,
  onToggleExpand,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  // Chevron rotation: points down when collapsed, flips up when expanded.
  // Same spring config as the recipe attachment card.
  const chevronProgress = useSharedValue(expanded ? 1 : 0);
  React.useEffect(() => {
    chevronProgress.value = withSpring(expanded ? 1 : 0, {
      damping: 15,
      stiffness: 150,
      mass: 0.8,
    });
  }, [expanded, chevronProgress]);
  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronProgress.value * 180}deg` }],
  }));

  // Same surfaces as the recipe attachment card / premium Holo chat screen.
  const inputBackground = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.55)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';

  return (
    <View style={styles.attachmentBlock}>
      <View
        style={[
          styles.attachmentCard,
          {
            backgroundColor: inputBackground,
            borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
          },
        ]}
      >
        <View style={[styles.attachmentThumb, { backgroundColor: accentSurface }]}>
          <Ionicons name="cart-outline" size={28} color={colors.deepTurquoise} />
        </View>
        <View style={styles.attachmentInfo}>
          <FitText style={[styles.attachmentLabel, { color: colors.deepTurquoise }]} numberOfLines={1}>
            {t('holo.shoppingChat.attached')}
          </FitText>
          <FitText style={[styles.attachmentTitle, { color: colors.text }]} numberOfLines={2}>
            {title}
          </FitText>
        </View>
        <TouchableOpacity
          style={[styles.attachmentToggle, { backgroundColor: accentSurface }]}
          onPress={onToggleExpand}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={
            expanded ? t('holo.shoppingChat.collapse') : t('holo.shoppingChat.expand')
          }
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.7}
        >
          <Animated.View style={chevronAnimatedStyle}>
            <Ionicons name="chevron-down" size={18} color={colors.deepTurquoise} />
          </Animated.View>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  attachmentBlock: {
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  // Accent variant values copied verbatim from RecipeAttachmentCard.
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1.5,
    padding: spacing.md,
    gap: spacing.md,
  },
  attachmentThumb: {
    width: 60,
    height: 60,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentInfo: {
    flex: 1,
    minWidth: 0,
  },
  attachmentLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  attachmentTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 3,
  },
  attachmentToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ShoppingListAttachmentCard;
