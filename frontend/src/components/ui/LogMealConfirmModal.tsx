/**
 * LogMealConfirmModal — step 2 of the meal logging flow (after the servings
 * modal): asks "Log this meal?" with the calculated nutrition for ONE serving,
 * and only saves the meal when "Log meal" is tapped. Closing the card declines
 * the log, and only the log: the products the user asked to remove still leave
 * the fridge. Same glass style as ServingsModal.
 *
 * The four numbers are prefilled from the calculation but editable, for the
 * cook who knows the real values differ. They are a correction of THIS log
 * entry only: kcal is never recalculated from the macros here, and nothing is
 * written back to the product rules, the recipe or the fridge.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { Button } from '@/components/ui/Button';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
// Number pads have no return key, and the app's root ✓ bar cannot show above a
// modal — this wrapper carries the bar that closes the keyboard from in here.
import { Modal } from '@/components/ui/Modal';
import { TextInput } from '@/components/ui/TextInput';
import type { PortionNutrition } from '@/utils/mealNutrition';
import { spacing } from '@/theme';

type PortionField = keyof PortionNutrition;

type PortionDraft = Record<PortionField, string>;

/** A translated line, cut into its plain text and the numbers the user can edit. */
type LinePart = { text: string } | { field: PortionField };

/**
 * Marks where an editable number sits inside a translated line, so the line can
 * be split into text segments and inputs without assuming any word order.
 */
const FIELD_MARK = '\u0001';

const draftValue = (value: number): string => String(value);

/**
 * Keep the field to a number: decimal-pad is only a hint, and a hardware or
 * third-party keyboard can still put letters and a second separator in here.
 * Mirrors the product rule sheet's amount fields.
 */
function sanitizeAmount(raw: string): string {
  const digitsAndSeparators = raw.replace(/[^0-9.,]/g, '');
  const separator = digitsAndSeparators.search(/[.,]/);
  if (separator < 0) return digitsAndSeparators;
  const decimals = digitsAndSeparators
    .slice(separator + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2);
  return digitsAndSeparators.slice(0, separator + 1) + decimals;
}

/** An empty or unparsable field logs as 0; negatives cannot be typed at all. */
function draftNumber(raw: string): number {
  const value = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

/**
 * Width for an inline field, from its own digits: a fixed width would either
 * clip a four-digit kcal or leave a gap in the middle of the sentence.
 */
function inlineWidth(value: string, fontSize: number): number {
  return Math.max(value.length, 1) * fontSize * 0.62 + 6;
}

interface LogMealConfirmModalProps {
  visible: boolean;
  /**
   * Nutrition for ONE serving. Null when no ingredient had per-100g data:
   * the kcal lines are hidden entirely (no zeros, no placeholders).
   */
  portion: PortionNutrition | null;
  /** Called on the close icon, the backdrop or back: declines the log only. */
  onClose: () => void;
  /**
   * Called when "Log meal" is tapped — only then is the meal saved. Carries the
   * values as they stand in the fields, which is what should be logged.
   */
  onConfirm: (portion: PortionNutrition | null) => void;
}

export const LogMealConfirmModal: React.FC<LogMealConfirmModalProps> = ({
  visible,
  portion,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const opacity = useRef(new Animated.Value(0)).current;

  // The numbers as they currently stand in the fields. Local to the open card:
  // reopening starts again from the calculated values.
  const [draft, setDraft] = useState<PortionDraft>({ kcal: '', protein: '', fat: '', carbs: '' });
  const [focusedField, setFocusedField] = useState<PortionField | null>(null);

  // (i) tooltip explaining the P · F · C letters, same pattern as the
  // "Estimated total" info bubble on the shopping list screen.
  const [macrosInfoVisible, setMacrosInfoVisible] = useState(false);
  const [macrosInfoAnchor, setMacrosInfoAnchor] = useState<{ offset: number; showAbove: boolean } | null>(null);
  const macrosInfoOpacity = useRef(new Animated.Value(0)).current;
  const macrosInfoIconRef = useRef<View>(null);

  const openMacrosInfo = useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setMacrosInfoAnchor({ offset, showAbove });
      setMacrosInfoVisible(true);
      macrosInfoOpacity.setValue(0);
      Animated.timing(macrosInfoOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (macrosInfoIconRef.current?.measureInWindow) {
      macrosInfoIconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [macrosInfoOpacity]);

  const closeMacrosInfo = useCallback(() => {
    Animated.timing(macrosInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setMacrosInfoVisible(false);
    });
  }, [macrosInfoOpacity]);

  useEffect(() => {
    if (visible) {
      setDraft({
        kcal: portion ? draftValue(portion.kcal) : '',
        protein: portion ? draftValue(portion.protein) : '',
        fat: portion ? draftValue(portion.fat) : '',
        carbs: portion ? draftValue(portion.carbs) : '',
      });
      setFocusedField(null);
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    } else {
      setMacrosInfoVisible(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleConfirm = useCallback(() => {
    onConfirm(
      portion
        ? {
            kcal: draftNumber(draft.kcal),
            protein: draftNumber(draft.protein),
            fat: draftNumber(draft.fat),
            carbs: draftNumber(draft.carbs),
          }
        : null,
    );
  }, [draft, onConfirm, portion]);

  /**
   * The translated line split into the text around each number, so every
   * language keeps its own wording and order.
   */
  const splitLine = useCallback(
    (key: string, fallback: string, placeholders: Record<string, PortionField>): LinePart[] => {
      const marked = Object.fromEntries(
        Object.keys(placeholders).map((name) => [name, `${FIELD_MARK}${name}${FIELD_MARK}`]),
      );
      return t(key, fallback, marked)
        .split(FIELD_MARK)
        .map<LinePart>((part) =>
          placeholders[part] ? { field: placeholders[part] } : { text: part },
        )
        .filter((part) => !('text' in part) || part.text.length > 0);
    },
    [t],
  );

  const kcalParts = useMemo(
    () => splitLine('selectedItems.kcalPerServing', '{{kcal}} kcal per serving', { kcal: 'kcal' }),
    [splitLine],
  );

  const macrosParts = useMemo(
    () => splitLine('selectedItems.macrosPerServing', 'P {{protein}} · F {{fat}} · C {{carbs}}', {
      protein: 'protein',
      fat: 'fat',
      carbs: 'carbs',
    }),
    [splitLine],
  );

  const fieldLabel = (field: PortionField): string => {
    if (field === 'kcal') return t('scan.nutrition.calories', 'Calories');
    if (field === 'protein') return t('scan.nutrition.protein', 'Protein');
    if (field === 'fat') return t('scan.nutrition.fat', 'Fat');
    return t('scan.nutrition.carbs', 'Carbs');
  };

  /**
   * One editable number sitting in the middle of a sentence: it reads as plain
   * text until it is being edited, when the accent underline appears.
   */
  const renderField = (field: PortionField, fontSize: number, color: string) => (
    <TextInput
      key={field}
      style={[
        styles.field,
        {
          color,
          fontSize,
          width: inlineWidth(draft[field], fontSize),
          borderBottomColor: focusedField === field ? colors.deepTurquoise : 'transparent',
        },
      ]}
      value={draft[field]}
      onChangeText={(next) =>
        setDraft((current) => ({ ...current, [field]: sanitizeAmount(next) }))
      }
      onFocus={() => setFocusedField(field)}
      onBlur={() => setFocusedField((current) => (current === field ? null : current))}
      placeholder="0"
      placeholderTextColor={colors.textTertiary}
      selectionColor={colors.deepTurquoise}
      keyboardType="decimal-pad"
      maxLength={6}
      selectTextOnFocus
      underlineColorAndroid="transparent"
      accessibilityLabel={fieldLabel(field)}
    />
  );

  const renderLine = (
    parts: LinePart[],
    fontSize: number,
    textColor: string,
    fieldColor: string,
    textStyle: StyleProp<TextStyle>,
  ) => (
    <View style={styles.line}>
      {parts.map((part, index) =>
        'field' in part ? (
          renderField(part.field, fontSize, fieldColor)
        ) : (
          <Text key={`text-${index}`} style={[textStyle, { color: textColor }]}>
            {part.text}
          </Text>
        ),
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.root, { opacity }]}>
        <TouchableOpacity
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isLight ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.6)' },
          ]}
          activeOpacity={1}
          onPress={onClose}
        />

        <KeyboardAvoidingView
          style={styles.centerArea}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none"
        >
          <View
            // The card swallows its own taps: with fields on it, a miss beside a
            // number must not read as a tap on the backdrop and close the card.
            onStartShouldSetResponder={() => true}
            style={[
              styles.card,
              {
                borderColor: isLight ? 'rgba(50,192,181,0.35)' : 'rgba(50,192,181,0.3)',
                shadowColor: colors.deepTurquoise,
              },
              // Android: expo-blur is unreliable, use a solid tinted surface.
              Platform.OS !== 'ios' && {
                backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(26,26,26,0.97)',
              },
            ]}
          >
            {Platform.OS === 'ios' && (
              <BlurView
                intensity={60}
                tint={isLight ? 'light' : 'dark'}
                style={[
                  StyleSheet.absoluteFill,
                  styles.cardBlur,
                  { backgroundColor: isLight ? 'rgba(255,255,255,0.75)' : 'rgba(26,26,26,0.72)' },
                ]}
              />
            )}

            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel', 'Cancel')}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>

            <Text style={[styles.praise, { color: colors.text }]}>
              {t('recipeDetailScreen.alerts.logMealTitle', 'Log this meal?')}
            </Text>

            {portion && (
              <View style={styles.nutritionBlock}>
                {renderLine(kcalParts, 20, colors.text, colors.deepTurquoise, styles.kcalLine)}
                <View style={styles.macrosRow}>
                  {renderLine(
                    macrosParts,
                    14,
                    colors.textSecondary,
                    colors.textSecondary,
                    styles.macrosLine,
                  )}
                  <Pressable
                    ref={macrosInfoIconRef}
                    onPress={openMacrosInfo}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('selectedItems.macrosInfo', 'P = protein, F = fat, C = carbs, in grams per serving.')}
                  >
                    <View
                      style={[
                        styles.macrosInfoIcon,
                        { borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
                      ]}
                    >
                      <Text style={[styles.macrosInfoIconText, { color: colors.deepTurquoise }]}>i</Text>
                    </View>
                  </Pressable>
                </View>
              </View>
            )}

            <Button
              title={t('selectedItems.logMeal', 'Log meal')}
              onPress={handleConfirm}
              variant="primary"
              size="medium"
              style={styles.confirmButton}
            />
          </View>
        </KeyboardAvoidingView>

        {macrosInfoVisible && (
          <Pressable style={StyleSheet.absoluteFill} onPress={closeMacrosInfo}>
            <Animated.View
              style={[
                styles.macrosInfoTooltip,
                macrosInfoAnchor?.showAbove
                  ? { bottom: macrosInfoAnchor.offset }
                  : { top: macrosInfoAnchor?.offset ?? 0 },
                { opacity: macrosInfoOpacity },
              ]}
            >
              <View style={styles.macrosInfoClip}>
                {Platform.OS === 'ios' ? (
                  <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                    <View style={[styles.macrosInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                      <Text style={[styles.macrosInfoText, { color: colors.textSecondary }]}>
                        {t('selectedItems.macrosInfo', 'P = protein, F = fat, C = carbs, in grams per serving.')}
                      </Text>
                    </View>
                  </BlurView>
                ) : (
                  <View style={[styles.macrosInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                    <Text style={[styles.macrosInfoText, { color: colors.textSecondary }]}>
                      {t('selectedItems.macrosInfo', 'P = protein, F = fat, C = carbs, in grams per serving.')}
                    </Text>
                  </View>
                )}
              </View>
            </Animated.View>
          </Pressable>
        )}
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    ...(Platform.OS === 'android' && { elevation: 12 }),
  },
  cardBlur: {
    borderRadius: 20,
  },
  praise: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.lg,
    // Keeps a long translated title clear of the close icon.
    paddingHorizontal: 24,
  },
  nutritionBlock: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  kcalLine: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 26,
  },
  macrosLine: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
  field: {
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 0,
    paddingHorizontal: 0,
    // Space is reserved at rest so focusing a field cannot nudge the line.
    borderBottomWidth: 1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  macrosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: spacing.xs,
  },
  macrosInfoIcon: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  macrosInfoIconText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  macrosInfoTooltip: {
    position: 'absolute',
    left: spacing.lg,
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.35)',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  macrosInfoClip: {
    borderRadius: 15,
    overflow: 'hidden',
  },
  macrosInfoInner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  macrosInfoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  confirmButton: {
    alignSelf: 'stretch',
  },
  closeButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    padding: 4,
    zIndex: 1,
  },
});

export default LogMealConfirmModal;
