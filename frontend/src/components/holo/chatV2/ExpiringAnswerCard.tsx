/**
 * Chat v2 "use these first" answer (mockup `00-chatref-3`, left): one row per
 * product with its emoji, amount and an amber expiry line, a "Use" pill that
 * opens recipes for that product, then "Dinner with all three" / "Not now".
 * Nothing changes in the fridge from here.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { translateProductName } from '@/utils/productNameTranslation';
import { useProductNameCache } from '@/utils/productNameCache';
import { useTranslation } from 'react-i18next';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useInventoryStore } from '@/store/useInventoryStore';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { spacing } from '@/theme';
import { AnswerActions, AnswerNote, AnswerRow, RowPill, useChatV2Palette } from './AnswerPrimitives';

export interface ExpiringAnswerItem {
  id?: string;
  name: string;
  emoji?: string | null;
  quantity?: number | null;
  unit?: string | null;
  days_until_expiry: number;
}

interface Props {
  items: ExpiringAnswerItem[];
  testID?: string;
}

const COLLAPSED = 3;

/** "expires tomorrow", "2 days left", "expired yesterday" — the fridge's own words. */
export function expiryLabel(days: number, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (days < 0) {
    const ago = Math.abs(days);
    return ago === 1 ? t('home.expiredYesterday') : t('holoCards.expiring.expiredDaysAgo', { count: ago });
  }
  if (days === 0) return t('holoCards.expiring.expiresToday');
  if (days === 1) return t('holoCards.expiring.expiresTomorrow');
  return t('holoCards.expiring.daysLeft', { count: days });
}

export const ExpiringAnswerCard: React.FC<Props> = ({ items, testID = 'expiring-answer' }) => {
  const { t } = useTranslation();
  useProductNameCache((st) => st.version);
  const p = useChatV2Palette();
  const navigation = useNavigation<any>();
  const { formatWithUnit } = useMeasurementSystem();
  const inventoryCount = useInventoryStore((s) => s.items.length);
  const [expanded, setExpanded] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  if (items.length === 0) return null;
  const visible = expanded ? items : items.slice(0, COLLAPSED);
  const hidden = items.length - visible.length;

  // Through `Main`: this card also renders in the topic chat, which lives on the
  // root stack where a bare 'Recipes' is not a known screen.
  const openRecipes = (names: string[]) => navigation.popTo('Main', { screen: 'Recipes', params: { selectedItems: enrichForRecipeSearch(names) } });

  return (
    <View testID={testID}>
      {visible.map((item, index) => {
        const amount = item.quantity != null && item.unit ? formatWithUnit(item.quantity, item.unit) : null;
        const urgent = item.days_until_expiry <= 1;
        return (
          <AnswerRow
            key={item.id || `${item.name}-${index}`}
            emoji={resolveProductEmoji(item.name, undefined, item.emoji)}
            title={amount ? `${translateProductName(item.name)} · ${amount}` : translateProductName(item.name)}
            detail={expiryLabel(item.days_until_expiry, t)}
            detailColor={item.days_until_expiry < 0 ? p.critical : urgent ? p.warn : p.muted}
            divider={index < visible.length - 1 || hidden > 0}
            right={<RowPill label={t('holoChatV2.expiring.use')} onPress={() => openRecipes([item.name])} testID={`${testID}-use-${index}`} />}
            testID={`${testID}-row-${index}`}
          />
        );
      })}
      {hidden > 0 ? (
        <TouchableOpacity onPress={() => setExpanded(true)} style={styles.more} accessibilityRole="button" testID={`${testID}-more`}>
          <Text style={[styles.moreText, { color: p.primary }]}>{t('holoChatV2.more', { count: hidden })}</Text>
        </TouchableOpacity>
      ) : null}
      {!dismissed ? (
        <AnswerActions
          primary={{
            label: t('holoChatV2.expiring.dinner_all', { count: items.length }),
            onPress: () => openRecipes(items.map((i) => i.name)),
            testID: `${testID}-dinner`,
          }}
          secondary={{ label: t('holoChatV2.not_now'), onPress: () => setDismissed(true), testID: `${testID}-not-now` }}
        />
      ) : null}
      <AnswerNote text={t('holoChatV2.expiring.note', { count: inventoryCount })} />
    </View>
  );
};

const styles = StyleSheet.create({
  more: { paddingVertical: spacing.sm },
  moreText: { fontSize: 14, fontWeight: '600' },
});
