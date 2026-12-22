/**
 * Board S4 (18 Nov 2026): after the store, one quiet card says what the trip
 * came to — bought, not found, spent (with prices) — and how the week's
 * challenge moved. Closes with the cross; never shown twice for one trip.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import type { TripSummary } from '@/shopping/trip';

const GOLD = '#D9C08A';

export const TripSummaryCard: React.FC<{ trip: TripSummary; spent: string | null; challengeLine: string | null; onClose: () => void }> = ({ trip, spent, challengeLine, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const figures = [
    { key: 'bought', value: `${trip.bought}/${trip.total}`, label: t('shoppingV3.trip.bought') },
    { key: 'notFound', value: String(trip.notFound), label: t('shoppingV3.trip.notFound') },
    ...(spent ? [{ key: 'spent', value: spent, label: t('shoppingV3.trip.spent') }] : []),
  ];
  return (
    <View style={[styles.card, { borderColor: 'rgba(217,192,138,0.35)' }]} testID="shopping-trip-summary">
      <View style={styles.head}>
        <Text style={[styles.eyebrow, { color: GOLD }]}>{t('shoppingV3.trip.eyebrow')}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')} testID="shopping-trip-close">
          <Ionicons name="close" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{trip.bought === trip.total ? t('shoppingV3.trip.title_all') : t('shoppingV3.trip.title')}</Text>
      <View style={styles.row}>
        {figures.map((f, i) => (
          <View key={f.key} style={[styles.fig, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.cardBorder, paddingLeft: 16 }]}>
            <Text style={[styles.value, { color: f.key === 'notFound' && trip.notFound > 0 ? colors.critical : colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {f.value}
            </Text>
            <Text style={[styles.label, { color: colors.textTertiary }]} numberOfLines={1}>
              {f.label}
            </Text>
          </View>
        ))}
      </View>
      {challengeLine ? <Text style={[styles.line, { color: colors.textSecondary }]}>{challengeLine}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: 20, marginBottom: 16, backgroundColor: 'rgba(217,192,138,0.06)' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.2 },
  title: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4, marginTop: 8, marginBottom: 16 },
  row: { flexDirection: 'row' },
  fig: { flex: 1, paddingRight: 8 },
  value: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4 },
  label: { fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 2 },
  line: { fontSize: 13, lineHeight: 18, marginTop: 14 },
});
