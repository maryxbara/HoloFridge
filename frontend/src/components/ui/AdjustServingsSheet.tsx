/**
 * "Adjust Servings": − N +, an "Original: N servings" hint with Reset when the
 * value differs from the original, and Done. The recipe page and the Used
 * Ingredients preview of Update inventory share it.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Modal } from '@/components/ui/Modal';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

interface AdjustServingsSheetProps {
  visible: boolean;
  value: number;
  onChange: (next: number) => void;
  onClose: () => void;
  min?: number;
  max?: number;
  /** Shows the hint and Reset while `value` differs from it; null hides both. */
  original?: number | null;
  onReset?: () => void;
}

export const AdjustServingsSheet: React.FC<AdjustServingsSheetProps> = ({ visible, value, onChange, onClose, min = 1, max = Infinity, original = null, onReset }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isDark = colors.scheme === 'dark';
  const showOriginal = original != null && value !== original;

  return (
    <Modal visible={visible} transparent={true} animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.servingsModalOverlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {}}
          style={[
            styles.servingsModalContainer,
            { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' },
          ]}
        >
          <Text style={[styles.servingsModalTitle, { color: colors.text }]}>
            {t('recipeDetailScreen.adjustServings', 'Adjust Servings')}
          </Text>
          <View style={styles.servingsModalContent}>
            <TouchableOpacity
              style={[styles.servingsButton, { borderColor: colors.deepTurquoise }]}
              onPress={() => onChange(Math.max(min, value - 1))}
              testID="servings-minus"
            >
              <Ionicons name="remove" size={24} color={colors.deepTurquoise} />
            </TouchableOpacity>
            <View style={styles.servingsValueContainer}>
              <Text style={[styles.servingsValue, { color: colors.text }]}>
                {value}
              </Text>
              <Text style={[styles.servingsLabel, { color: colors.textSecondary }]}>
                {t('recipeDetailScreen.servings', 'servings')}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.servingsButton, { borderColor: colors.deepTurquoise }]}
              onPress={() => onChange(Math.min(max, value + 1))}
              testID="servings-plus"
            >
              <Ionicons name="add" size={24} color={colors.deepTurquoise} />
            </TouchableOpacity>
          </View>
          {showOriginal && (
            <Text style={[styles.servingsHint, { color: colors.textSecondary }]}>
              {t('recipeDetailScreen.originalServings', 'Original: {{count}} servings', { count: original })}
            </Text>
          )}
          <View style={styles.servingsModalButtons}>
            {showOriginal && onReset && (
              <TouchableOpacity
                style={[styles.servingsResetButton, { borderColor: colors.textSecondary }]}
                onPress={onReset}
              >
                <Text style={[styles.servingsResetText, { color: colors.textSecondary }]}>
                  {t('recipeDetailScreen.resetServings', 'Reset')}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.servingsDoneButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={onClose}
              testID="servings-done"
            >
              <Text style={[styles.servingsDoneText, { color: colors.whiteGlacier }]}>
                {t('common.done', 'Done')}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  servingsModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  servingsModalContainer: {
    borderRadius: 20,
    padding: spacing.xl,
    width: '80%',
    maxWidth: 320,
    alignItems: 'center',
  },
  servingsModalTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: spacing.lg,
  },
  servingsModalContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    marginBottom: spacing.md,
  },
  servingsButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  servingsValueContainer: {
    alignItems: 'center',
    minWidth: 80,
  },
  servingsValue: {
    ...textStyles.h1,
    fontSize: 36,
    fontWeight: '700',
  },
  servingsLabel: {
    ...textStyles.caption,
    fontSize: 14,
    marginTop: 2,
  },
  servingsHint: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  servingsModalButtons: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
    width: '100%',
    justifyContent: 'center',
  },
  servingsResetButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: 12,
    borderWidth: 1,
  },
  servingsResetText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
  },
  servingsDoneButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    borderRadius: 12,
    flex: 1,
    alignItems: 'center',
  },
  servingsDoneText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
});

export default AdjustServingsSheet;
