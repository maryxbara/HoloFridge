/**
 * RecipeAttachmentCard — the "Ask me anything about this recipe" hint + the
 * "RECIPE ATTACHED" card.
 *
 * Extracted verbatim from the premium Holo chat screen so the exact same UI can
 * be reused by `RecipeChatPanel` on the recipe detail screen. Styling and copy
 * are intentionally identical — do not restyle.
 */

import React from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { getCoverThumbnailImageUrl } from '@/services/api';
import type { RecipeChatAttachment } from './types';

const THUMB_SIZE = 40;
const ACCENT_THUMB_SIZE = 60;

interface RecipeAttachmentCardProps {
  attachment: Pick<RecipeChatAttachment, 'recipeId' | 'title' | 'imageUrl'>;
  /** Show the "Ask me anything about this recipe." hint (only before any messages). */
  showHint: boolean;
  /** Tapping the "×" affordance. Used when the card is not `expandable`. */
  onRemove: () => void;
  /**
   * Visual size. `default` matches the premium Holo chat composer attachment.
   * `accent` is a slightly larger, more prominent card (used on the full-page
   * recipe chat, where the recipe is the focal accent).
   */
  variant?: 'default' | 'accent';
  /**
   * When true, the trailing affordance becomes a chevron that expands/collapses
   * the full recipe view instead of a "×" that removes the attachment.
   */
  expandable?: boolean;
  /** Whether the full recipe view is currently expanded (chevron flips). */
  expanded?: boolean;
  /** Tapping the chevron toggles the expanded state. */
  onToggleExpand?: () => void;
}

export const RecipeAttachmentCard: React.FC<RecipeAttachmentCardProps> = ({
  attachment,
  showHint,
  onRemove,
  variant = 'default',
  expandable = false,
  expanded = false,
  onToggleExpand,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const isAccent = variant === 'accent';
  const thumbSizePt = isAccent ? ACCENT_THUMB_SIZE : THUMB_SIZE;

  // Chevron rotation: points down when collapsed, flips up when expanded.
  // Spring config mirrors the app's default chat spring for a consistent feel.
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

  // Same surfaces as the premium Holo chat screen.
  const inputBackground = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.55)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';

  return (
    <View style={styles.attachmentBlock}>
      {showHint && (
        <View style={styles.attachmentHintRow}>
          <Image
            source={require('@/assets/holo/holo.png')}
            style={styles.attachmentHintAvatar}
            resizeMode="contain"
          />
          <Text style={[styles.attachmentHintText, { color: colors.textSecondary }]}>
            {t('holo.recipeChat.hint')}
          </Text>
        </View>
      )}
      <View
        style={[
          styles.attachmentCard,
          isAccent && styles.attachmentCardAccent,
          {
            backgroundColor: inputBackground,
            borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
          },
        ]}
      >
        <Image
          source={
            attachment.imageUrl
              ? { uri: getCoverThumbnailImageUrl(attachment.imageUrl, thumbSizePt) }
              : getHoloChefImage(attachment.recipeId)
          }
          style={[styles.attachmentThumb, isAccent && styles.attachmentThumbAccent]}
          resizeMode="cover"
        />
        <View style={styles.attachmentInfo}>
          <FitText style={[styles.attachmentLabel, { color: colors.deepTurquoise }]} numberOfLines={1}>
            {t('holo.recipeChat.attached')}
          </FitText>
          <Text
            style={[styles.attachmentTitle, isAccent && styles.attachmentTitleAccent, { color: colors.text }]}
            numberOfLines={isAccent ? 2 : 1}
          >
            {attachment.title}
          </Text>
        </View>
        {expandable ? (
          <TouchableOpacity
            style={[styles.attachmentRemove, { backgroundColor: accentSurface }]}
            onPress={onToggleExpand}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={
              expanded ? t('holo.recipeChat.collapse') : t('holo.recipeChat.expand')
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.7}
          >
            <Animated.View style={chevronAnimatedStyle}>
              <Ionicons name="chevron-down" size={18} color={colors.deepTurquoise} />
            </Animated.View>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.attachmentRemove, { backgroundColor: accentSurface }]}
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={t('holo.recipeChat.remove')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={16} color={colors.deepTurquoise} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  attachmentBlock: {
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  attachmentHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  attachmentHintAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  attachmentHintText: {
    ...textStyles.caption,
    fontSize: 13,
    flex: 1,
  },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  attachmentCardAccent: {
    borderRadius: 22,
    borderWidth: 1.5,
    padding: spacing.md,
    gap: spacing.md,
  },
  attachmentThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: 10,
    backgroundColor: 'rgba(50, 192, 181, 0.08)',
  },
  attachmentThumbAccent: {
    width: ACCENT_THUMB_SIZE,
    height: ACCENT_THUMB_SIZE,
    borderRadius: 14,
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
    fontSize: 14,
    fontWeight: '600',
    marginTop: 1,
  },
  attachmentTitleAccent: {
    fontSize: 16,
    marginTop: 3,
  },
  attachmentRemove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default RecipeAttachmentCard;
