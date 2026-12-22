/**
 * ScopedAnswerCard — assistant answer for the scoped Holo chats (recipe and
 * shopping panels), in the premium card style: icon + bold title header, italic
 * intro, check rows for tips, numbered step circles, and a closing note.
 *
 * Falls back to parsing the plain text (**bold**, "- " bullet lines) when the
 * backend returned no structured answer, so an unparseable model reply still
 * reads as something other than a wall of text.
 *
 * Intentionally has NO overflow clipping and NO Reanimated entrance animation:
 * both misbehave inside the fullscreen Modal the panels present in, and were
 * visually cutting off the answer text.
 *
 * Every wrapping line (title, check rows, steps) puts its flex sizing on a
 * plain View wrapper and lets the Text inside stretch to that wrapper's width.
 * A Text is a Yoga leaf with a measure function, so making it the flex item
 * meant its height could be measured against a different width than it was
 * finally painted at — one line short for a line that wrapped near the edge,
 * which then painted over whatever followed it (the closing note). The wrapper
 * has no measure function, so its width is resolved from the flex line before
 * the text is measured, and card height always follows the painted text.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '@/theme';
import { AnswerText, renderAnswerInline } from './AnswerText';

/** Structured answer produced by the backend for a scoped chat. */
/** One replacement the recipe chat offers for a single ingredient. */
export interface ScopedSwapOption {
  name: string;
  amount?: string;
  note?: string;
}

export interface ScopedAnswerData {
  title?: string;
  intro?: string;
  bullets?: string[];
  steps?: string[];
  note?: string;
  /** "What can I use instead of X" — drawn as a picker by the chat v2 recipe panel. */
  swap?: { ingredient: string; options: ScopedSwapOption[] };
}

interface ScopedAnswerCardProps {
  content: string;
  answer?: ScopedAnswerData | null;
  /** Header glyph — the recipe chat uses cutlery, the shopping chat a cart. */
  iconName: keyof typeof Ionicons.glyphMap;
  isLight: boolean;
  textColor: string;
  secondaryColor: string;
  accentColor: string;
  accentSurface: string;
}

// Memoized: a streaming reply rewrites one message per chunk, and without this
// every answer already on screen re-parses its text on each of those chunks.
export const ScopedAnswerCard: React.FC<ScopedAnswerCardProps> = React.memo(function ScopedAnswerCard({
  content,
  answer,
  iconName,
  isLight,
  textColor,
  secondaryColor,
  accentColor,
  accentSurface,
}: ScopedAnswerCardProps) {
  const trimmed = (content || '').trim();
  if (!trimmed && !answer) return null;

  const cardStyle = [
    styles.answerCard,
    {
      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.4)',
      borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
    },
  ];

  if (answer && (answer.title || answer.intro || answer.bullets?.length || answer.steps?.length)) {
    return (
      <View style={cardStyle}>
        {!!answer.title && (
          <View style={styles.answerHeaderRow}>
            <View style={[styles.answerHeaderIcon, { backgroundColor: accentSurface }]}>
              <Ionicons name={iconName} size={14} color={accentColor} />
            </View>
            <View style={styles.rowTextFill}>
              <Text style={[styles.answerTitle, { color: textColor }]}>
                {renderAnswerInline(answer.title)}
              </Text>
            </View>
          </View>
        )}
        {!!answer.intro && (
          <Text style={[styles.answerIntro, { color: textColor }]}>
            {renderAnswerInline(answer.intro)}
          </Text>
        )}
        {!!answer.bullets?.length && (
          <View style={styles.answerSection}>
            {answer.bullets.map((item, i) => (
              <View key={`bl_${i}`} style={styles.answerBulletRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={16}
                  color={accentColor}
                  style={styles.answerCheckIcon}
                />
                <View style={styles.rowTextFill}>
                  <Text style={[styles.answerText, { color: textColor }]}>
                    {renderAnswerInline(item)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
        {!!answer.steps?.length && (
          <View style={styles.answerSection}>
            {answer.steps.map((step, i) => (
              <View key={`st_${i}`} style={styles.stepRow}>
                <View style={[styles.stepNumber, { backgroundColor: accentSurface }]}>
                  <Text style={[styles.stepNumberText, { color: accentColor }]}>{i + 1}</Text>
                </View>
                <View style={styles.rowTextFill}>
                  <Text style={[styles.answerText, { color: textColor }]}>
                    {renderAnswerInline(step)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
        {!!answer.note && (
          <Text style={[styles.answerNote, { color: secondaryColor }]}>
            {renderAnswerInline(answer.note)}
          </Text>
        )}
      </View>
    );
  }

  // Same line layout as every other Holo chat (paragraphs, bullets, steps, bold).
  return (
    <View style={cardStyle}>
      <AnswerText
        content={trimmed}
        textColor={textColor}
        accentColor={accentColor}
        accentSurface={accentSurface}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  answerCard: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    flexShrink: 1,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  answerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  answerHeaderIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Takes the width left over in a row after the leading glyph, so the Text it
  // wraps is measured at exactly the width it is painted at.
  rowTextFill: {
    flex: 1,
    minWidth: 0,
  },
  answerTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  answerIntro: {
    fontSize: 14.5,
    lineHeight: 21,
    fontStyle: 'italic',
    opacity: 0.9,
  },
  answerSection: {
    gap: spacing.sm,
    marginTop: 2,
  },
  answerBulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  answerCheckIcon: {
    marginTop: 2.5,
  },
  answerText: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  answerNote: {
    fontSize: 13,
    lineHeight: 19,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepNumberText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
