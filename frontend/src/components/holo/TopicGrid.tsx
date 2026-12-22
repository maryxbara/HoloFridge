/**
 * The Holo hub's topics (board F1, 17 Nov 2026): four glass cards (title, one
 * line, a pill with the user's own figure) and quiet text chips under them,
 * with Trainings last when the person has a trainer or the Premium plans.
 * Tapping a topic opens its chat. No network, no model.
 *
 * Earlier (S19, 9–12 Oct) each card carried that topic's Holo on a disc; the
 * polish boards keep Holo once, in the hero above.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { CARD_TOPICS, CHIP_TOPICS, cardPill, chipDetail, type ChatTopic, type TopicFacts } from '@/holo/topics';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useLux } from '@/components/lux/kit';

interface Props {
  onOpen: (topic: ChatTopic) => void;
  /** The pills and chip figures; without it the cards show title and line only. */
  facts?: TopicFacts;
  tourAnchorId?: string;
  /** "Trainings" after the chips: plans from the Legram library and the trainer's. */
  onTrainings?: () => void;
}

export const TopicGrid: React.FC<Props> = ({ onOpen, facts, tourAnchorId, onTrainings }) => {
  const { t } = useTranslation();
  const p = useLux();
  const rows = [CARD_TOPICS.slice(0, 2), CARD_TOPICS.slice(2, 4)];
  const cardBg = p.dark ? 'rgba(255,255,255,0.035)' : p.card;

  return (
    <View style={styles.wrap} testID="topic-grid">
      {rows.map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map((topic) => {
            const pill = facts ? cardPill(topic, facts) : null;
            const warn = pill?.tone === 'warn';
            return (
              <TouchableOpacity
                key={topic}
                style={[styles.card, { backgroundColor: cardBg, borderColor: p.cardBorder }]}
                onPress={() => onOpen(topic)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={t(`holoTopics.cards.${topic}.title`)}
                testID={`topic-card-${topic}`}
              >
                <FitText style={[styles.title, { color: p.ink }]} numberOfLines={2} minScale={0.75}>
                  {t(`holoTopics.cards.${topic}.title`)}
                </FitText>
                <FitText style={[styles.subtitle, { color: p.muted }]} numberOfLines={2}>
                  {t(`holoTopics.cards.${topic}.subtitle`)}
                </FitText>
                <View style={{ flex: 1 }} />
                {pill ? (
                  <View style={[styles.pill, { backgroundColor: p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(20,22,21,0.04)' }]} testID={`topic-pill-${topic}`}>
                    <View style={[styles.pillDot, { backgroundColor: warn ? p.gold : p.teal }]} />
                    <FitText style={[styles.pillText, { color: warn ? p.gold : p.soft }]} numberOfLines={1}>
                      {t(pill.key, pill.params)}
                    </FitText>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
        {CHIP_TOPICS.map((topic) => {
          const detail = facts ? chipDetail(topic, facts) : null;
          return (
            <TouchableOpacity
              key={topic}
              style={[styles.chip, { backgroundColor: cardBg, borderColor: p.ring }]}
              onPress={() => onOpen(topic)}
              accessibilityRole="button"
              testID={`topic-chip-${topic}`}
            >
              <Text style={[styles.chipText, { color: p.ink }]}>{t(`holoTopics.chips.${topic}`)}</Text>
              {detail ? (
                <Text style={[styles.chipDetail, { color: p.muted }]} testID={`topic-chip-detail-${topic}`}>
                  {detail}
                </Text>
              ) : null}
            </TouchableOpacity>
          );
        })}
        {onTrainings ? (
          <TouchableOpacity style={[styles.chip, { backgroundColor: cardBg, borderColor: p.ring }]} onPress={onTrainings} accessibilityRole="button" testID="topic-chip-trainings">
            <Text style={[styles.chipText, { color: p.ink }]}>{t('holoTopics.chips.trainings')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: 14, gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  card: { flex: 1, borderRadius: 24, borderWidth: 1, paddingHorizontal: 14, paddingTop: 16, paddingBottom: 14, minHeight: 128 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  subtitle: { fontSize: 12, lineHeight: 16, marginTop: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginTop: 14 },
  pillDot: { width: 5, height: 5, borderRadius: 3 },
  pillText: { fontSize: 11, fontWeight: '500' },
  chipsScroll: { marginHorizontal: -4, marginTop: 2 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: '500' },
  chipDetail: { fontSize: 13, fontWeight: '500' },
});
