/**
 * ServingsModal — asks how many servings a logged meal was.
 *
 * Shown when the user confirms the "Make My Recipe" flow: the meal is only
 * logged after answering; dismissing the modal cancels logging entirely.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme';

const MIN_SERVINGS = 0.5;
const MAX_SERVINGS = 12;
const SERVINGS_STEP = 0.5;

interface ServingsModalProps {
  visible: boolean;
  /** Called when the modal is dismissed without answering (cancels logging). */
  onClose: () => void;
  /** Called with the chosen servings value when the user confirms. */
  onConfirm: (servings: number) => void;
  /** Overrides the confirm button label (defaults to "Log meal"). */
  confirmLabel?: string;
  /**
   * Overrides the question. Flows that already know how many portions the dish
   * yields ask how many of them were eaten instead.
   */
  question?: string;
}

export const ServingsModal: React.FC<ServingsModalProps> = ({ visible, onClose, onConfirm, confirmLabel, question }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const [servings, setServings] = useState(1);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setServings(1);
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const stepServings = useCallback((delta: number) => {
    setServings((prev) => {
      // Round to the 0.5 grid to avoid floating point drift.
      const next = Math.round((prev + delta) * 2) / 2;
      return Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, next));
    });
  }, []);

  const formatServings = (value: number): string =>
    Number.isInteger(value) ? String(value) : value.toFixed(1);

  const canDecrement = servings > MIN_SERVINGS;
  const canIncrement = servings < MAX_SERVINGS;

  const stepButtonStyle = {
    borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.16)',
    backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.06)',
  };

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

        <View style={styles.centerArea} pointerEvents="box-none">
          <View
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

            <Text style={[styles.title, { color: colors.text }]}>
              {question ?? t('selectedItems.servingsQuestion', 'How many servings was this meal?')}
            </Text>

            <View style={styles.stepperRow}>
              <TouchableOpacity
                style={[styles.stepButton, stepButtonStyle, !canDecrement && styles.stepButtonDisabled]}
                onPress={() => stepServings(-SERVINGS_STEP)}
                disabled={!canDecrement}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Ionicons name="remove" size={22} color={colors.text} />
              </TouchableOpacity>

              <Text style={[styles.stepperValue, { color: colors.deepTurquoise }]}>
                {formatServings(servings)}
              </Text>

              <TouchableOpacity
                style={[styles.stepButton, stepButtonStyle, !canIncrement && styles.stepButtonDisabled]}
                onPress={() => stepServings(SERVINGS_STEP)}
                disabled={!canIncrement}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Ionicons name="add" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            <Button
              title={confirmLabel ?? t('selectedItems.logMeal', 'Log meal')}
              onPress={() => onConfirm(servings)}
              variant="primary"
              size="medium"
              style={styles.confirmButton}
            />
          </View>
        </View>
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
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.lg,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonDisabled: {
    opacity: 0.35,
  },
  stepperValue: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    minWidth: 88,
    marginHorizontal: spacing.md,
  },
  confirmButton: {
    alignSelf: 'stretch',
  },
});

export default ServingsModal;
