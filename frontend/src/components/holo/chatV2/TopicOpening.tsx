/**
 * What a topic chat shows before the first question (mockup
 * `holochat-C-topic`): Holo on his disc with two lines from the user's own
 * numbers, the one product that needs them (Fridge & food), then TRY ASKING
 * with the four suggested questions. No model is asked for any of it.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { translateProductName } from '@/utils/productNameTranslation';
import { useProductNameCache } from '@/utils/productNameCache';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { borderRadius, spacing } from '@/theme';
import type { ExpiringFact, Line, TopicQuestion } from '@/holo/topics';
import { HoloDisc } from './HoloDisc';
import { useChatV2Palette } from './AnswerPrimitives';
import { expiryLabel } from './ExpiringAnswerCard';

interface OpeningCardProps {
  title: Line;
  subtitle: Line;
  holoImage?: number;
  thinking?: boolean;
  testID?: string;
}

export const OpeningCard: React.FC<OpeningCardProps> = ({ title, subtitle, holoImage, thinking = false, testID = 'topic-chat-context' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  return (
    <View style={[styles.card, styles.openingCard, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]} testID={testID}>
      <HoloDisc size={64} imageSource={holoImage} animated animationState={thinking ? 'thinking' : 'idle'} glow testID="topic-chat-hero" />
      <View style={styles.openingText}>
        <Text style={[styles.openingTitle, { color: p.text }]}>{t(title.key, title.params)}</Text>
        <Text style={[styles.openingSubtitle, { color: p.muted }]}>{t(subtitle.key, subtitle.params)}</Text>
      </View>
    </View>
  );
};

interface ExpiringHighlightProps {
  item: ExpiringFact;
  onCook: () => void;
  testID?: string;
}

/** "Feta · 200 g — expires tomorrow — Cook with it" */
export const ExpiringHighlight: React.FC<ExpiringHighlightProps> = ({ item, onCook, testID = 'topic-chat-expiring' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const { formatWithUnit } = useMeasurementSystem();
  const amount = item.quantity != null && item.unit ? formatWithUnit(item.quantity, item.unit) : null;
  // 4 Dec 2026 (Mariia: "Cucumber" in a Ukrainian chat): the product's name in the reader's language.
  useProductNameCache((st) => st.version);
  const name = translateProductName(item.name);
  return (
    <View style={[styles.card, styles.highlight, { backgroundColor: p.surface, borderColor: p.warnBorder }]} testID={testID}>
      <View style={[styles.highlightBox, { backgroundColor: p.rowSurface }]}>
        {/* `item.emoji` is a stored Holo asset id ("emoji_0072"), not a glyph: render it
            through HoloEmoji (stored id > name keyword), or it prints as text. */}
        <HoloEmoji emoji={item.emoji ?? undefined} name={item.name} size={26} />
      </View>
      <View style={styles.highlightText}>
        <Text style={[styles.highlightTitle, { color: p.text }]} numberOfLines={2}>
          {amount ? `${name} · ${amount}` : name}
        </Text>
        <Text style={[styles.highlightDetail, { color: p.warn }]} numberOfLines={2}>
          {expiryLabel(item.daysUntil, t)}
        </Text>
      </View>
      <TouchableOpacity onPress={onCook} activeOpacity={0.85} accessibilityRole="button" style={[styles.highlightButton, { backgroundColor: p.primary }]} testID={`${testID}-cook`}>
        <FitText style={[styles.highlightButtonText, { color: p.onPrimary }]} numberOfLines={1}>
          {t('holoChatV2.opening.cook_with_it')}
        </FitText>
      </TouchableOpacity>
    </View>
  );
};

interface TryAskingProps {
  questions: readonly TopicQuestion[];
  labelFor: (q: TopicQuestion) => string;
  onAsk: (q: TopicQuestion) => void;
}

export const TryAsking: React.FC<TryAskingProps> = ({ questions, labelFor, onAsk }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  return (
    <View>
      <Text style={[styles.kicker, { color: p.kicker }]}>{t('holoTopics.chat.try')}</Text>
      <View style={[styles.card, styles.questions, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}>
        {questions.map((q, index) => (
          <TouchableOpacity
            key={q.key}
            onPress={() => onAsk(q)}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.question, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.hairline }]}
            testID={`topic-question-${q.key}`}
          >
            <Text style={[styles.questionText, { color: p.text }]}>{labelFor(q)}</Text>
            <Ionicons name="arrow-forward" size={16} color={p.primary} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.large, borderWidth: 1 },
  openingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, padding: spacing.base, marginBottom: spacing.md },
  openingText: { flex: 1, minWidth: 0 },
  openingTitle: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  openingSubtitle: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, paddingLeft: spacing.base, marginBottom: spacing.xl },
  highlightBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  highlightText: { flex: 1, minWidth: 0 },
  highlightTitle: { fontSize: 16, fontWeight: '600' },
  highlightDetail: { fontSize: 13, marginTop: 2 },
  highlightButton: { flexShrink: 1, maxWidth: '50%', paddingHorizontal: spacing.base, paddingVertical: spacing.sm + 2, borderRadius: borderRadius.round },
  highlightButtonText: { fontSize: 14, fontWeight: '600' },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', marginBottom: spacing.sm, marginLeft: spacing.xs },
  questions: { paddingHorizontal: spacing.base },
  question: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 52, paddingVertical: spacing.md },
  questionText: { flex: 1, fontSize: 16, lineHeight: 21 },
});
