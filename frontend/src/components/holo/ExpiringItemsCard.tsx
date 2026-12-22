/**
 * Expiring Items Card
 * Interactive card showing items that are expiring soon
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { CHAT_CARD_SURFACE_LIGHT } from '@/utils/glassmorphism';
import { spacing, textStyles } from '@/theme';
import { EXPIRING_SOON_DAYS } from '@/config/constants';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { openInventory } from '@/widgets/links';

interface ExpiringItem {
  id?: string;
  name: string;
  category?: string;
  expiration_date: string;
  quantity?: number;
  unit?: string;
  days_until_expiry: number;
}

interface ExpiringItemsCardProps {
  items: ExpiringItem[];
  isStreaming?: boolean;
}

type NavigationProp = StackNavigationProp<RootStackParamList>;

/** Rows shown before the list is collapsed behind a "show full list" toggle. */
const COLLAPSED_ITEM_COUNT = 5;

/**
 * Button labels wrap onto two lines in longer languages, and a word such as
 * "Переглянути" is wider than the space the icon leaves.
 */
const actionLabelProps = {
  numberOfLines: 2,
  android_hyphenationFrequency: 'full',
} as const;

const SOFT_HYPHEN = '\u00AD';
const MIN_HYPHENATED_LENGTH = 7;
const HYPHEN_CHUNK = 3;

/**
 * Marks break points inside long words. iOS Text cannot hyphenate on its own,
 * and the renderer draws a hyphen only where it actually breaks, so
 * "Переглянути" reads "Перегляну-/ти" rather than "Переглянут/и".
 */
function withSoftHyphens(label: string): string {
  return label
    .split(' ')
    .map(word => {
      if (word.length < MIN_HYPHENATED_LENGTH) return word;

      const parts: string[] = [];
      for (let i = 0; i < word.length; i += HYPHEN_CHUNK) {
        parts.push(word.slice(i, i + HYPHEN_CHUNK));
      }

      // Never leave a single character stranded on its own line.
      const last = parts.pop() as string;
      if (last.length < 2 && parts.length > 0) {
        parts.push((parts.pop() as string) + last);
      } else {
        parts.push(last);
      }

      return parts.join(SOFT_HYPHEN);
    })
    .join(' ');
}

export const ExpiringItemsCard: React.FC<ExpiringItemsCardProps> = ({
  items,
  isStreaming = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();
  const { formatWithUnit } = useMeasurementSystem();
  const [expanded, setExpanded] = React.useState(false);

  const hiddenCount = Math.max(items.length - COLLAPSED_ITEM_COUNT, 0);
  const visibleItems = expanded ? items : items.slice(0, COLLAPSED_ITEM_COUNT);

  // Styled here instead of via the shared Card: that one forces an opaque
  // white, border-free surface on Android, which vanishes against the chat's
  // white surface. The iOS-only shadow mirrors the shared Card — keep in sync.
  const cardSurface = isLight
    ? CHAT_CARD_SURFACE_LIGHT
    : {
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        borderColor: 'rgba(255, 255, 255, 0.12)',
        borderWidth: 1,
      };
  const cardShadow = Platform.OS === 'android'
    ? {}
    : isLight
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.14,
          shadowRadius: 8,
        }
      : theme.shadows.level1;
  const itemBackground = isLight
    ? 'rgba(50, 192, 181, 0.08)'
    : 'rgba(50, 192, 181, 0.15)';
  const urgentBackground = isLight
    ? 'rgba(255, 107, 107, 0.12)'
    : 'rgba(255, 107, 107, 0.2)';
  const buttonBackground = isLight
    ? 'rgba(50, 192, 181, 0.15)'
    : 'rgba(50, 192, 181, 0.25)';

  // Already-expired items also arrive here, with a negative day count. Colours,
  // icons and labels match the home screen's expiry list so the same product
  // reads the same way in both places.
  const expiredBackground = isLight
    ? 'rgba(220, 53, 69, 0.15)'
    : 'rgba(220, 53, 69, 0.25)';

  const getUrgencyColor = (days: number) => {
    if (days < 0) return '#DC3545'; // Deep red - already expired
    if (days <= 1) return '#FF6B6B'; // Red - urgent
    if (days <= EXPIRING_SOON_DAYS) return '#FFA500'; // Orange - warning
    return colors.deepTurquoise; // Teal - normal
  };

  const getUrgencyIcon = (days: number): keyof typeof Ionicons.glyphMap => {
    if (days < 0) return 'close-circle';
    if (days <= 1) return 'alert-circle';
    if (days <= EXPIRING_SOON_DAYS) return 'warning';
    return 'time-outline';
  };

  const formatDaysText = (days: number) => {
    if (days < 0) {
      const daysAgo = Math.abs(days);
      if (daysAgo === 1) return t('home.expiredYesterday', 'Expired yesterday');
      return t('holoCards.expiring.expiredDaysAgo', { count: daysAgo });
    }
    if (days === 0) return t('holoCards.expiring.expiresToday');
    if (days === 1) return t('holoCards.expiring.expiresTomorrow');
    return t('holoCards.expiring.daysLeft', { count: days });
  };

  // A list of nothing but expired products must not be titled "Expiring Soon".
  const allExpired = items.length > 0 && items.every(item => item.days_until_expiry < 0);
  const cardTitle = allExpired
    ? t('home.expiryGroups.expired', 'Expired')
    : t('holoCards.expiring.expiringSoon');

  // Through root routes: this card also renders in the topic chat, which lives
  // on the root stack where the tab names alone are not known screens.
  const handleViewInventory = () => {
    openInventory(navigation as any);
  };

  const handleGenerateRecipes = () => {
    const rawNames = items.map(item => item.name);
    const enrichedNames = enrichForRecipeSearch(rawNames);
    (navigation as any).popTo('Main', { screen: 'Recipes', params: { selectedItems: enrichedNames } });
  };

  if (items.length === 0) {
    return (
      <View style={[styles.card, cardSurface, cardShadow, { padding: spacing.xl }]}>
        <View style={styles.emptyContainer}>
          <Ionicons name="checkmark-circle" size={48} color={colors.deepTurquoise} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {t('holoCards.expiring.allGood')} 🎉
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            {t('holoCards.expiring.noExpiring', { days: EXPIRING_SOON_DAYS })}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, cardSurface, cardShadow, { padding: spacing.lg }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="timer-outline" size={20} color={colors.deepTurquoise} />
          <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {cardTitle}
          </FitText>
        </View>
        <View style={[styles.badge, { backgroundColor: urgentBackground }]}>
          <FitText
            style={[styles.badgeText, { color: allExpired ? '#DC3545' : '#FF6B6B' }]}
            numberOfLines={1}
          >
            {t('holoCards.expiring.itemCount', { count: items.length })}
          </FitText>
        </View>
      </View>

      {/*
        Not a ScrollView: nested inside the chat's ScrollView it captured the
        vertical pan (making the whole screen unscrollable) and always reserved
        its full maxHeight, leaving a tall empty area under a single item.
        The card now sizes to its content and the chat scrolls as usual.
      */}
      <View style={styles.itemsContainer}>
        {visibleItems.map((item, index) => {
          const urgencyColor = getUrgencyColor(item.days_until_expiry);
          const urgencyIcon = getUrgencyIcon(item.days_until_expiry);
          const background = item.days_until_expiry < 0
            ? expiredBackground
            : item.days_until_expiry <= 1
              ? urgentBackground
              : itemBackground;

          return (
            <View
              key={item.id || `${item.name}-${index}`}
              style={[styles.item, { backgroundColor: background }]}
            >
              <View style={styles.itemLeft}>
                <View style={[styles.iconCircle, { backgroundColor: urgencyColor + '20' }]}>
                  <Ionicons name={urgencyIcon} size={18} color={urgencyColor} />
                </View>
                <View style={styles.itemInfo}>
                  <FitText style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
                    {item.name}
                  </FitText>
                  {item.quantity != null && item.unit && (
                    <Text style={[styles.itemQuantity, { color: colors.textSecondary }]}>
                      {formatWithUnit(item.quantity, item.unit)}
                    </Text>
                  )}
                </View>
              </View>
              <View style={styles.itemRight}>
                <FitText style={[styles.daysText, { color: urgencyColor }]} numberOfLines={2}>
                  {formatDaysText(item.days_until_expiry)}
                </FitText>
              </View>
            </View>
          );
        })}
      </View>

      {hiddenCount > 0 && (
        <TouchableOpacity
          style={[styles.expandToggle, { backgroundColor: buttonBackground }]}
          onPress={() => setExpanded(prev => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          activeOpacity={0.7}
        >
          <Text style={[styles.expandToggleText, { color: colors.deepTurquoise }]}>
            {expanded
              ? t('holo.shoppingChat.collapse', 'Hide full list')
              : t('holoCards.proactiveSuggestion.more', { count: hiddenCount })}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-forward'}
            size={16}
            color={colors.deepTurquoise}
          />
        </TouchableOpacity>
      )}

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: buttonBackground }]}
          onPress={handleViewInventory}
        >
          <Ionicons name="list-outline" size={18} color={colors.deepTurquoise} />
          <Text
            style={[styles.actionButtonText, { color: colors.deepTurquoise }]}
            {...actionLabelProps}
          >
            {withSoftHyphens(t('holoCards.expiring.viewInventory'))}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.primaryButton, { backgroundColor: colors.deepTurquoise }]}
          onPress={handleGenerateRecipes}
        >
          <Ionicons name="restaurant-outline" size={18} color="#FFFFFF" />
          <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]} {...actionLabelProps}>
            {withSoftHyphens(t('holoCards.expiring.getRecipes'))}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    marginBottom: spacing.sm,
    // Stretch to the message container's width instead of sizing to content.
    // The percentage minWidth this replaced did not resolve once the inner
    // ScrollView was removed, collapsing the card to ~half width and squeezing
    // item names into a few characters per line.
    alignSelf: 'stretch',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    // The title yields space to the badge instead of pushing it off the card.
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    ...textStyles.h3,
    fontSize: 16,
    fontWeight: '600',
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    borderRadius: 12,
    flexShrink: 0,
    marginLeft: spacing.sm,
  },
  badgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  itemsContainer: {
    marginBottom: spacing.md,
  },
  item: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0, // Allow flex shrinking
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: {
    flex: 1,
    minWidth: 0, // Allow flex shrinking for text truncation
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
  },
  itemQuantity: {
    ...textStyles.caption,
    fontSize: 13,
  },
  itemRight: {
    alignItems: 'flex-end',
    // Must shrink: labels like "Прострочено 18 днів тому" are several times
    // longer than "2 days left" and otherwise squeeze the product name to nothing.
    flexShrink: 1,
    maxWidth: '42%',
    marginLeft: spacing.sm,
  },
  daysText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  expandToggleText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: 12,
  },
  primaryButton: {
    // Primary button styles
  },
  actionButtonText: {
    ...textStyles.body,
    fontSize: 13,
    fontWeight: '600',
    // Takes only the space the icon leaves. Without this the label claims the
    // button's full width, pushing the icon out past the rounded background.
    // Left-aligned so its first glyph sits right next to that icon.
    flex: 1,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
});

