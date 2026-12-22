/**
 * Holo chat in the winter season (25 Nov 2026 mockup "Чат · v2"): one card in
 * the chat's own style — what is coming and three chips that open the
 * Christmas recipes, the Holiday table and Advent. No model is asked.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useChatV2Palette } from '@/components/holo/chatV2/AnswerPrimitives';
import { winterCountdown } from '@/season/winter';
import { adventSeason } from '@/season/advent';

export function HolidayChatCard({ now }: { now?: Date }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const p = useChatV2Palette();
  const cd = winterCountdown(now);
  const eyebrow =
    cd.kind === 'christmas' ? t('winter.to_christmas', { count: cd.days }) : cd.kind === 'new_year' ? t('winter.to_new_year', { count: cd.days }) : t('christmas.eyebrow');
  const chips: { key: string; label: string; go: () => void }[] = [
    { key: 'recipes', label: t('holidayChat.recipes'), go: () => navigation.navigate('ChristmasRecipes') },
    { key: 'table', label: t('holidayTable.title'), go: () => navigation.navigate('Inventory') },
    ...(adventSeason(now) ? [{ key: 'advent', label: t('advent.title'), go: () => navigation.navigate('Advent') }] : []),
  ];
  return (
    <View style={styles.row}>
    <View style={[styles.card, { backgroundColor: p.holoBubble, borderColor: 'rgba(217,192,138,0.38)' }]} testID="holiday-chat-card">
      <Text style={styles.k}>{eyebrow.toUpperCase()}</Text>
      <Text style={[styles.title, { color: p.text }]}>{t('holidayChat.title')}</Text>
      <Text style={[styles.sub, { color: p.muted }]}>{t('holidayChat.sub')}</Text>
      <View style={styles.chips}>
        {chips.map((c) => (
          <TouchableOpacity key={c.key} onPress={c.go} style={styles.chip} accessibilityRole="button" testID={`holiday-chat-${c.key}`}>
            <Text style={styles.chipT}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 27 Nov 2026 (mockup "Чат v2"): a gold-edged message from Holo, under the greeting bubble.
  row: { paddingLeft: 40, marginBottom: 12 },
  card: { borderRadius: 22, borderBottomLeftRadius: 7, borderWidth: 1, padding: 16 },
  k: { fontSize: 10, letterSpacing: 2.4, fontWeight: '600', color: '#C9A967' },
  title: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  sub: { fontSize: 13, marginTop: 4, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(46,196,182,0.5)', paddingHorizontal: 12, paddingVertical: 7 },
  chipT: { fontSize: 12.5, color: '#2EC4B6', fontWeight: '600' },
});
