/**
 * Add Item Actions Component
 * Scan buttons for photo, barcode, and receipt scanning
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity as RNTouchableOpacity, Platform } from 'react-native';
import { TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

// Use gesture handler TouchableOpacity on Android for better touch handling
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

interface AddItemActionsProps {
  onScanPhoto: () => void;
  onScanBarcode: () => void;
  onScanReceipt: () => void;
  isLoading?: {
    photo?: boolean;
    barcode?: boolean;
    receipt?: boolean;
  };
}

export const AddItemActions: React.FC<AddItemActionsProps> = ({
  onScanPhoto,
  onScanBarcode,
  onScanReceipt,
  isLoading = {},
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { t } = useTranslation();

  const ActionButton: React.FC<{
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    loading?: boolean;
  }> = ({ icon, label, onPress, loading }) => (
    <TouchableOpacity
      style={[
        styles.actionButton,
        {
          backgroundColor: isLight
            ? 'rgba(255, 255, 255, 0.65)'
            : 'rgba(255, 255, 255, 0.08)',
          borderColor: colors.divider,
        },
      ]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.7}
    >
      {loading ? (
        <View style={styles.loadingContainer}>
          <Text style={[styles.actionLabel, { color: colors.textSecondary }]}>
            {t('uiComponents.scanning')}
          </Text>
        </View>
      ) : (
        <>
          <Ionicons name={icon} size={24} color={colors.deepTurquoise} />
          <Text style={[styles.actionLabel, { color: colors.text }]}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <ActionButton
        icon="camera-outline"
        label={t('uiComponents.scanPhoto')}
        onPress={onScanPhoto}
        loading={isLoading.photo}
      />
      <ActionButton
        icon="qr-code-outline"
        label={t('uiComponents.scanBarcode')}
        onPress={onScanBarcode}
        loading={isLoading.barcode}
      />
      <ActionButton
        icon="receipt-outline"
        label={t('uiComponents.scanReceipt')}
        onPress={onScanReceipt}
        loading={isLoading.receipt}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    borderRadius: 16,
    borderWidth: 1,
    gap: spacing.xs,
  },
  actionLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    fontSize: 12,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

