/**
 * "Here's what I'd do now" (S14, Part C2, reference `home-what-id-do-now-sheet.jpg`).
 * Opened from the header Holo: every ranked card for the page (≤ 6), each a
 * row with an icon, one sentence, a small "OPENS …" label and either a
 * chevron or an inline action (favourite_restock → "Add"). Nothing in here
 * changes data: the inline action also only navigates to the add flow, where
 * the user confirms.
 */

import React, { useEffect } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { Card as GuideCardModel, CardType } from '@/guide/rules';
import { cardRecipe, runCardAction, runFallbackTarget } from '@/guide/navigate';
import { cardBody, fallbackText } from '@/guide/copy';
import { FALLBACK_ICON } from '@/guide/fallback';
import { useHoloFallback } from '@/guide/useHoloFallback';
import { useGuideStore } from '@/guide/store';

export interface WhatIdDoSheetProps {
  visible: boolean;
  cards: readonly GuideCardModel[];
  onClose: () => void;
  onAction?: (card: GuideCardModel) => boolean | void;
  testID?: string;
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const ICONS: Partial<Record<CardType, IconName>> = {
  expiring_recipe: 'leaf-outline',
  inventory_check: 'cube-outline',
  past_date_review: 'time-outline',
  dinner_within_kcal: 'flame-outline',
  protein_low: 'fitness-outline',
  photo_lunch: 'camera-outline',
  cook_it_anyway: 'restaurant-outline',
  pinned_suggestion: 'sparkles-outline',
  favourite_restock: 'cart-outline',
  budget_swap: 'wallet-outline',
  weekly_list: 'list-outline',
  slot_due: 'alarm-outline',
  slot_empty: 'calendar-outline',
  connect_health: 'walk-outline',
  connect_kcal: 'flame-outline',
  active_day_bigger_dinner: 'walk-outline',
  evening_checkin: 'moon-outline',
  tip: 'bulb-outline',
};

export const WhatIdDoSheet: React.FC<WhatIdDoSheetProps> = ({ visible, cards, onClose, onAction, testID = 'what-id-do-sheet' }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const navigation = useNavigation<any>();
  const markSeen = useGuideStore((s) => s.markSeen);
  const dismiss = useGuideStore((s) => s.dismiss);
  const rows = cards.filter((c) => c.type !== 'tip');
  const fallbackLine = useHoloFallback(visible && rows.length === 0);

  // Keyed on the card types, not the array: the host builds a new array every render.
  const cardKey = cards.map((c) => c.type).join('|');
  useEffect(() => {
    if (visible) markSeen(cards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, cardKey, markSeen]);

  if (!visible) return null;

  const act = (card: GuideCardModel) => {
    onClose();
    if (onAction && onAction(card) === true) return;
    runCardAction(card, navigation);
  };

  const fallback = fallbackText(t, fallbackLine, i18n.language);
  const actFallback = () => {
    onClose();
    runFallbackTarget(fallbackLine.target, navigation);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={t('guide.later')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID={testID}>
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <View style={styles.header}>
            <View style={styles.avatar}>
            <HoloHologram size={56} intensity={0.8} interactive={false} animationState="idle" />
          </View>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>{t('guide.sheet_title')}</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('guide.sheet_subtitle')}</Text>
            </View>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {rows.length === 0 ? (
              <TouchableOpacity
                onPress={actFallback}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={fallback}
                style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                testID={`${testID}-fallback`}
              >
                <View style={[styles.icon, { backgroundColor: colors.background }]}>
                  <Ionicons name={FALLBACK_ICON[fallbackLine.id]} size={20} color={colors.text} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.body, { color: colors.text }]}>{fallback}</Text>
                </View>
                {fallbackLine.target ? <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} /> : null}
              </TouchableOpacity>
            ) : (
              rows.map((card) => {
                const body = cardBody(t, card);
                if (!body) return null;
                // The "opens" line names the exact recipe when one resolves (8 Oct), else the destination.
                const opens = cardRecipe(card)?.title || t(`guide.opens.${card.destination}`, { defaultValue: '' });
                const inline = card.inlineAction ? t(`guide.inline.${card.inlineAction}`) : null;
                return (
                  <TouchableOpacity
                    key={card.type}
                    onPress={() => act(card)}
                    onLongPress={() => dismiss(card)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={body}
                    accessibilityHint={t('guide.row_hint')}
                    style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                    testID={`${testID}-${card.type}`}
                  >
                    <View style={[styles.icon, { backgroundColor: colors.background }]}>
                      <Ionicons name={ICONS[card.type] ?? 'bulb-outline'} size={20} color={colors.deepTurquoise} />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.body, { color: colors.text }]}>{body}</Text>
                      {opens ? <Text style={[styles.opens, { color: colors.deepTurquoise }]}>{opens.toUpperCase()}</Text> : null}
                    </View>
                    {inline ? (
                      <View style={[styles.inline, { backgroundColor: colors.deepTurquoise }]}>
                        <Text style={[styles.inlineText, { color: '#FFFFFF' }]}>{inline}</Text>
                      </View>
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>

          <TouchableOpacity onPress={onClose} style={styles.later} accessibilityRole="button" testID={`${testID}-later`}>
            <Text style={[styles.laterText, { color: colors.textSecondary }]}>{t('guide.later')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  headerText: { flex: 1 },
  title: { ...textStyles.h3, fontWeight: '600' },
  subtitle: { ...textStyles.caption, marginTop: 2 },
  list: { marginTop: spacing.base },
  listContent: { paddingBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, padding: spacing.base, marginBottom: spacing.md },
  icon: { width: 44, height: 44, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  rowText: { flex: 1, marginRight: spacing.sm },
  body: { ...textStyles.body },
  opens: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1, marginTop: spacing.xs },
  inline: { minHeight: 36, borderRadius: borderRadius.round, paddingHorizontal: spacing.base, alignItems: 'center', justifyContent: 'center' },
  inlineText: { ...textStyles.caption, fontWeight: '700' },
  later: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.base, marginTop: spacing.xs },
  laterText: { ...textStyles.action },
});
