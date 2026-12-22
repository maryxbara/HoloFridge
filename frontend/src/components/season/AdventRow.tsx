/**
 * Home's way into Advent (1–24 December, under the Winter table card): one
 * quiet row — today's door and how many are open.
 */

import { HOME_GAP } from '@/theme/spacing';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { adventSeason, doneThisYear, todaysDoor, useAdventStore } from '@/season/advent';

export function AdventRow({ now }: { now?: Date }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const store = useAdventStore();
  if (!adventSeason(now)) return null;
  const done = doneThisYear(store, now);
  // Before 1 December (26 Nov 2026, Mariia): the row shows, door 1 locked, "opens on 1 December".
  const day = todaysDoor(done, now);
  const notYet = !day;
  const finishedToday = !notYet && done.includes(day);
  return (
    <Pressable
      onPress={() => navigation.navigate('Advent')}
      style={({ pressed }) => [styles.row, { backgroundColor: colors.card, borderColor: 'rgba(217,192,138,0.45)' }, pressed && { opacity: 0.9 }]}
      accessibilityRole="button"
      testID="advent-row"
    >
      <View style={styles.num}>
        {notYet ? <Ionicons name="lock-closed" size={16} color="#F7F1E3" /> : <Text style={styles.numT}>{day}</Text>}
      </View>
      <View style={styles.flex}>
        <Text style={styles.k}>{t('advent.row_eyebrow', { count: done.length, total: 24 }).toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {notYet ? t('advent.closed') : finishedToday ? t('advent.row_done') : t(`advent.door_${day}_title`)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: 1, padding: 12, marginBottom: HOME_GAP },
  num: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#1F4A3A', borderWidth: 1, borderColor: '#D9C08A', alignItems: 'center', justifyContent: 'center' },
  numT: { color: '#F7F1E3', fontWeight: '700', fontSize: 16 },
  flex: { flex: 1 },
  k: { fontSize: 9.5, letterSpacing: 2.4, fontWeight: '600', color: '#C9A967' },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', marginTop: 3 },
});
