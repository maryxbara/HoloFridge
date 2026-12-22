/**
 * AnswerText — the one way an assistant sentence is laid out in every Holo
 * chat (main chat, topic chats, recipe and shopping panels).
 *
 * Plain lines render as paragraphs, "- " / "• " lines as dot bullets,
 * "1." / "1)" lines as numbered steps, and **bold** segments inline. The
 * surfaces keep their own bubble or card around it; only the text layout is
 * shared, so an answer reads the same wherever Holo gives it.
 */

import React from 'react';
import { View, Text, StyleSheet, type TextStyle, type StyleProp } from 'react-native';
import { spacing } from '@/theme';

/** Render **bold** segments inside a line of the assistant answer. */
export function renderAnswerInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter((p) => p.length > 0);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <Text key={`b_${i}`} style={styles.answerBold}>
        {part.slice(2, -2)}
      </Text>
    ) : (
      <React.Fragment key={`t_${i}`}>{part}</React.Fragment>
    )
  );
}

export interface AnswerLine {
  kind: 'text' | 'bullet' | 'step';
  text: string;
  /** 1-based step number, only for `step` lines. */
  number?: number;
}

const BULLET_RE = /^[-•*]\s+/;
const STEP_RE = /^(\d{1,2})[.)]\s+/;

/** Split an answer into paragraph / bullet / step lines. Exported for tests. */
export function parseAnswerLines(content: string): AnswerLine[] {
  const lines: AnswerLine[] = [];
  (content || '')
    .trim()
    .split('\n')
    .forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      if (BULLET_RE.test(line)) {
        lines.push({ kind: 'bullet', text: line.replace(BULLET_RE, '') });
        return;
      }
      const step = STEP_RE.exec(line);
      if (step) {
        lines.push({ kind: 'step', number: Number(step[1]), text: line.replace(STEP_RE, '') });
        return;
      }
      lines.push({ kind: 'text', text: line });
    });
  return lines;
}

interface AnswerTextProps {
  content: string;
  textColor: string;
  accentColor: string;
  /** Soft surface behind the step numbers (falls back to the accent at low alpha). */
  accentSurface?: string;
  /** Overrides for the body text (font size, line height). */
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export const AnswerText: React.FC<AnswerTextProps> = React.memo(function AnswerText({
  content,
  textColor,
  accentColor,
  accentSurface,
  textStyle,
  testID,
}) {
  const lines = parseAnswerLines(content);
  if (lines.length === 0) return null;
  const bodyStyle = [styles.answerText, { color: textColor }, textStyle];
  const stepSurface = accentSurface ?? 'rgba(50, 192, 181, 0.18)';

  return (
    <View style={styles.block} testID={testID}>
      {lines.map((line, i) => {
        if (line.kind === 'bullet') {
          return (
            <View key={`l_${i}`} style={styles.answerBulletRow}>
              <View style={[styles.answerBulletDot, { backgroundColor: accentColor }]} />
              <View style={styles.rowTextFill}>
                <Text style={bodyStyle}>{renderAnswerInline(line.text)}</Text>
              </View>
            </View>
          );
        }
        if (line.kind === 'step') {
          return (
            <View key={`l_${i}`} style={styles.stepRow}>
              <View style={[styles.stepNumber, { backgroundColor: stepSurface }]}>
                <Text style={[styles.stepNumberText, { color: accentColor }]}>{line.number}</Text>
              </View>
              <View style={styles.rowTextFill}>
                <Text style={bodyStyle}>{renderAnswerInline(line.text)}</Text>
              </View>
            </View>
          );
        }
        return (
          <Text key={`l_${i}`} style={bodyStyle}>
            {renderAnswerInline(line.text)}
          </Text>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  block: {
    gap: spacing.sm,
  },
  // Takes the width left over in a row after the leading glyph, so the Text it
  // wraps is measured at exactly the width it is painted at.
  rowTextFill: {
    flex: 1,
    minWidth: 0,
  },
  answerText: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  answerBold: {
    fontWeight: '700',
  },
  answerBulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  answerBulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 8.5,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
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
