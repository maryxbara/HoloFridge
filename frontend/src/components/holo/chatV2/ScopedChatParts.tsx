/**
 * The pieces the recipe chat and the list chat share in chat v2 (mockups
 * `docs/mockups/chats`, 9 Oct): the header with its kicker, the attachment
 * card for the recipe or the list, Holo's opening bubble, the TRY / MAKE IT
 * chips, the Holo answer bubble that wraps any card, and the scoped answer
 * laid out as text.
 *
 * Presentational only; what a chip or a button does belongs to the panel.
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { AnswerText } from '@/components/holo/AnswerText';
import type { ScopedAnswerData } from '@/components/holo/ScopedAnswerCard';
import { presentReportAiDialog } from '@/utils/reportAiContent';
import { borderRadius, spacing } from '@/theme';
import { HoloDisc } from './HoloDisc';
import { AnswerNote, TypingDots, useChatV2Palette } from './AnswerPrimitives';

/* ---------------------------------------------------------------- header */

interface ScopedChatHeaderProps {
  kicker: string;
  title: string;
  onBack: () => void;
  onHistory: () => void;
  testID?: string;
}

export const ScopedChatHeader: React.FC<ScopedChatHeaderProps> = ({ kicker, title, onBack, onHistory, testID = 'scoped-chat' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  return (
    <View style={styles.header} testID={`${testID}-header`}>
      <TouchableOpacity
        onPress={onBack}
        style={styles.headerButton}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        testID={`${testID}-back`}
      >
        <Ionicons name="chevron-back" size={24} color={p.text} />
      </TouchableOpacity>
      <View style={styles.headerText}>
        <Text style={[styles.kicker, { color: p.kicker }]} numberOfLines={1}>
          {kicker}
        </Text>
        <Text style={[styles.headerTitle, { color: p.text }]} numberOfLines={1} testID={`${testID}-title`}>
          {title}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onHistory}
        style={[styles.headerIcon, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={t('holo.history.title')}
        testID={`${testID}-history`}
      >
        <Ionicons name="time-outline" size={20} color={p.text} />
      </TouchableOpacity>
    </View>
  );
};

/* ------------------------------------------------------------ attachment */

export interface AttachmentMetaPart {
  text: string;
  /** Turquoise ("8 of 9 at home"). */
  accent?: boolean;
}

interface ScopedAttachmentCardProps {
  /** The recipe photo; the icon box when there is none. */
  imageUrl?: string | null;
  iconName?: keyof typeof Ionicons.glyphMap;
  title: string;
  meta: AttachmentMetaPart[];
  expanded: boolean;
  onToggle: () => void;
  testID?: string;
}

export const ScopedAttachmentCard: React.FC<ScopedAttachmentCardProps> = ({ imageUrl, iconName = 'cart-outline', title, meta, expanded, onToggle, testID = 'scoped-attachment' }) => {
  const p = useChatV2Palette();
  return (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      style={[styles.attachment, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}
      testID={testID}
    >
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.attachmentImage} resizeMode="cover" />
      ) : (
        <View style={[styles.attachmentImage, styles.attachmentIcon, { backgroundColor: p.disc }]}>
          <Ionicons name={iconName} size={24} color={p.primary} />
        </View>
      )}
      <View style={styles.attachmentText}>
        <Text style={[styles.attachmentTitle, { color: p.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.attachmentMeta, { color: p.muted }]} numberOfLines={1}>
          {meta.map((part, index) => (
            <React.Fragment key={index}>
              {index > 0 ? ' · ' : ''}
              <Text style={part.accent ? { color: p.primary, fontWeight: '600' } : undefined}>{part.text}</Text>
            </React.Fragment>
          ))}
        </Text>
      </View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={p.muted} />
    </TouchableOpacity>
  );
};

/* --------------------------------------------------------------- opening */

interface OpeningBubbleProps {
  /** The bold line from the user's own data ("You have 3 of 10 ingredients at home."). */
  title: string;
  /** The quiet line under it ("Ready in 19 minutes."). */
  subtitle?: string;
  holoImage?: number;
  thinking?: boolean;
  /** Outer spacing override (the Activity page sits it among cards). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Holo on his disc with two lines from the user's own data. Same card as the
 * topic chats' `OpeningCard` (surface fill, bold title, muted subtitle),
 * Mariia 10 Oct.
 */
export const OpeningBubble: React.FC<OpeningBubbleProps> = ({ title, subtitle, holoImage, thinking = false, style, testID = 'scoped-opening' }) => {
  const p = useChatV2Palette();
  return (
    <View style={[styles.opening, { backgroundColor: p.surface, borderColor: p.surfaceBorder }, style]} testID={testID}>
      <HoloDisc size={64} imageSource={holoImage} animated animationState={thinking ? 'thinking' : 'idle'} glow />
      <View style={styles.openingText}>
        <Text style={[styles.openingTitle, { color: p.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.openingSubtitle, { color: p.muted }]}>{subtitle}</Text> : null}
      </View>
    </View>
  );
};

/* ----------------------------------------------------------------- chips */

export interface TryChip {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

interface TryChipsProps {
  kicker: string;
  chips: TryChip[];
  onPress: (chip: TryChip) => void;
  /** The quiet line under the chips ("Your list changes only when you apply."). */
  note?: string;
  testID?: string;
}

export const TryChips: React.FC<TryChipsProps> = ({ kicker, chips, onPress, note, testID = 'scoped-try' }) => {
  const p = useChatV2Palette();
  return (
    <View testID={testID}>
      <Text style={[styles.kicker, styles.tryKicker, { color: p.kicker }]}>{kicker}</Text>
      <View style={styles.chips}>
        {chips.map((chip) => (
          <TouchableOpacity
            key={chip.id}
            onPress={() => onPress(chip)}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.chip, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}
            testID={`${testID}-${chip.id}`}
          >
            <Ionicons name={chip.icon} size={16} color={p.primary} />
            <Text style={[styles.chipText, { color: p.text }]} numberOfLines={1}>
              {chip.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {note ? <Text style={[styles.tryNote, { color: p.muted }]}>{note}</Text> : null}
    </View>
  );
};

/* --------------------------------------------------------- holo bubble */

interface HoloAnswerBubbleProps {
  children?: React.ReactNode;
  pending?: boolean;
  /** Long-press reports the answer; the id and text identify it. */
  messageId?: string;
  reportText?: string;
  holoImage?: number;
  /** Full width (cards); a text answer keeps its natural width. */
  wide?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const HoloAnswerBubble: React.FC<HoloAnswerBubbleProps> = ({ children, pending = false, messageId, reportText, holoImage, wide = false, style, testID }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const report = React.useCallback(() => {
    if (!messageId) return;
    presentReportAiDialog({ feature: 'holo', messageId, contentExcerpt: (reportText ?? '').slice(0, 2048) });
  }, [messageId, reportText]);
  return (
    <View style={[styles.holoRow, style]} testID={testID}>
      <HoloDisc size={42} fill={0.86} imageSource={holoImage} style={styles.avatar} />
      <TouchableOpacity
        activeOpacity={0.9}
        onLongPress={report}
        disabled={pending || !messageId}
        accessibilityHint={t('holo.reportResponseHint')}
        style={[styles.bubble, styles.holoBubble, wide ? styles.holoBubbleWide : null, { backgroundColor: p.holoBubble, borderColor: p.holoBubbleBorder }]}
      >
        {pending ? <TypingDots testID={testID ? `${testID}-typing` : undefined} /> : children}
      </TouchableOpacity>
    </View>
  );
};

/* -------------------------------------------------------- scoped answer */

interface ScopedAnswerV2Props {
  content: string;
  answer?: ScopedAnswerData | null;
  /** Leave the note out when the card below shows its own. */
  hideNote?: boolean;
  /** Leave the bullets out when a card below draws them (swap options). */
  hideBullets?: boolean;
}

/** The recipe/list answer as text: bold heading, sentence, bullets or steps, footnote. */
export const ScopedAnswerV2: React.FC<ScopedAnswerV2Props> = ({ content, answer, hideNote = false, hideBullets = false }) => {
  const p = useChatV2Palette();
  if (!answer) {
    return content ? <AnswerText content={content} textColor={p.text} accentColor={p.primary} textStyle={styles.holoText} /> : null;
  }
  const body = [
    answer.intro ?? '',
    ...(hideBullets ? [] : (answer.bullets ?? []).map((b) => `- ${b}`)),
    ...(answer.steps ?? []).map((s, i) => `${i + 1}. ${s}`),
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <View>
      {answer.title ? <Text style={[styles.answerTitle, { color: p.text }]}>{answer.title}</Text> : null}
      {body ? <AnswerText content={body} textColor={p.text} accentColor={p.primary} textStyle={styles.holoText} /> : null}
      {!hideNote && answer.note ? <AnswerNote text={answer.note} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginLeft: -spacing.sm },
  headerText: { flex: 1, minWidth: 0, marginRight: spacing.sm },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase' },
  headerTitle: { fontSize: 22, fontWeight: '700', lineHeight: 28 },
  headerIcon: { width: 44, height: 44, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },

  attachment: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: borderRadius.large, borderWidth: 1, marginBottom: spacing.md },
  attachmentImage: { width: 56, height: 56, borderRadius: 14 },
  attachmentIcon: { alignItems: 'center', justifyContent: 'center' },
  attachmentText: { flex: 1, minWidth: 0 },
  attachmentTitle: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  attachmentMeta: { fontSize: 13, lineHeight: 18, marginTop: 2 },

  opening: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, padding: spacing.base, borderRadius: borderRadius.large, borderWidth: 1, marginBottom: spacing.xl },
  openingText: { flex: 1, minWidth: 0 },
  openingTitle: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  openingSubtitle: { fontSize: 14, lineHeight: 19, marginTop: 2 },

  tryKicker: { marginBottom: spacing.sm, marginLeft: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingVertical: spacing.md, borderRadius: borderRadius.round, borderWidth: 1 },
  chipText: { fontSize: 15, fontWeight: '500' },
  tryNote: { fontSize: 13, lineHeight: 18, marginTop: spacing.md, marginLeft: spacing.xs },

  holoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.md },
  avatar: { marginBottom: 2 },
  bubble: { paddingHorizontal: spacing.base, paddingVertical: spacing.md, borderRadius: borderRadius.large - 4 },
  holoBubble: { flexShrink: 1, maxWidth: '88%', borderWidth: 1, borderBottomLeftRadius: 6 },
  holoBubbleWide: { flex: 1, maxWidth: undefined },
  holoText: { fontSize: 16, lineHeight: 23 },
  answerTitle: { fontSize: 16, lineHeight: 23, fontWeight: '700', marginBottom: 2 },
});
