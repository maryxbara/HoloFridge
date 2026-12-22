/**
 * The level exam's rule card (Academy v2, board 1, screen 02): Holo in a
 * small ring, "8 of 10 passes", "No timer. Retake any day." and how many
 * are right on the first try so far.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { TURQUOISE_BORDER } from './LessonParts';

const HOLO = require('@/assets/holo/holo.png');
const DISC = 40;

export function ExamRule({ right }: { right: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-exam-rule">
      <View style={[styles.disc, { borderColor: TURQUOISE_BORDER }]}>
        <Image source={HOLO} style={styles.holo} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors />
      </View>
      <View style={styles.text}>
        <Text style={[styles.rule, { color: colors.text }]}>{t('academy.exam.rule')}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.exam.rule_sub')}</Text>
      </View>
      <View style={[styles.chip, { borderColor: colors.cardBorder }]}>
        <Text style={[styles.chipText, { color: colors.textSecondary }]} testID="academy-exam-right">
          {t('academy.exam.right_chip', { n: right })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, marginTop: spacing.base },
  disc: { width: DISC, height: DISC, borderRadius: DISC / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  holo: { width: DISC * 0.6, height: DISC * 0.6 },
  text: { flex: 1 },
  rule: { ...textStyles.body, fontWeight: '600' },
  sub: { ...textStyles.caption, marginTop: 2 },
  chip: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  chipText: { ...textStyles.caption, fontWeight: '600' },
});
