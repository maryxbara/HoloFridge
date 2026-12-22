/**
 * The badge moment (reference `docs/mockups/files/profile-07-badge-earned.jpg`):
 * a small card over the dimmed page — the medal, "RARE BADGE · +50 XP" in
 * gold, the name, Holo's one sentence, and "Tap anywhere to close". One badge
 * per bubble, no confetti.
 */

import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeMedal } from '@/components/achievements/BadgeMedal';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { badge as badgeOf, RARITY_RIM, type BadgeKey } from '@/achievements/catalog';
import { useBadgeCopy } from '@/achievements/copy';
import { useSavingsCurrency } from '@/achievements/useSavingsCurrency';
import { inCurrency } from '@/achievements/progress';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';

export interface BadgeEarnedBubbleProps {
  badgeKey: BadgeKey;
  onDismiss: () => void;
}

export const BadgeEarnedBubble: React.FC<BadgeEarnedBubbleProps> = ({ badgeKey, onDismiss }) => {
  const { t } = useTranslation();
  const currency = useSavingsCurrency();
  const data = useAchievementsV2((s) => s.data);
  const copy = useBadgeCopy(currency);
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const b = inCurrency(badgeOf(badgeKey), data, currency);
  const rim = RARITY_RIM[b.rarity];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <TouchableOpacity activeOpacity={1} onPress={onDismiss} style={[styles.backdrop, { backgroundColor: light ? 'rgba(245, 247, 250, 0.9)' : 'rgba(10, 10, 10, 0.86)' }]} testID="badge-earned">
        <View style={[styles.card, { backgroundColor: light ? '#FFFFFF' : '#121816', borderColor: light ? 'rgba(50, 192, 181, 0.45)' : 'rgba(50, 192, 181, 0.5)', shadowColor: colors.deepTurquoise }]}>
          <BadgeMedal size={64} icon={b.icon} rim={rim} earned />
          <View style={styles.text}>
            <Text style={[styles.eyebrow, { color: b.rarity === 'common' ? colors.deepTurquoise : rim }]} testID="badge-earned-eyebrow">
              {t(`achievementsV2.rarity.${b.rarity}`)} · +{b.xp} XP
            </Text>
            <Text style={[styles.title, { color: colors.text }]} testID="badge-earned-title">
              {copy(b, 'title')}
            </Text>
            <Text style={[styles.body, { color: colors.textTertiary }]} numberOfLines={2}>
              {copy(b, 'earned')}
            </Text>
          </View>
        </View>
        <Text style={[styles.close, { color: colors.textTertiary }]}>{t('streak.unlock.footer')}</Text>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: { width: '100%', flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 0 } },
  text: { flex: 1, minWidth: 0, marginLeft: spacing.lg },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h2, fontWeight: '700', marginTop: 2 },
  body: { ...textStyles.caption, marginTop: 2 },
  close: { ...textStyles.caption, marginTop: spacing.lg },
});
