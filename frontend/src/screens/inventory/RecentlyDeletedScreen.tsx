/**
 * Recently Deleted Screen
 * Shows inventory items deleted within the last 24 hours with restore option.
 */

import React, { useEffect, useCallback, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useRecentlyDeletedStore, type DeletedInventoryItem } from '@/store/useRecentlyDeletedStore';
import { getProductIcon } from '@/utils/productIcons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { Card } from '@/components/ui/Card';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, textStyles } from '@/theme';

export const RecentlyDeletedScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const isDark = colors.scheme === 'dark';
  const { formatWithUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const { items, fetchDeletedItems, restoreItem } = useRecentlyDeletedStore();
  const [restoredNotification, setRestoredNotification] = useState<string | null>(null);

  // Restore modal state
  const [restoreModalItem, setRestoreModalItem] = useState<DeletedInventoryItem | null>(null);
  const [restoreQuantityInput, setRestoreQuantityInput] = useState('');

  useEffect(() => {
    fetchDeletedItems();
  }, []);

  // Cleared on unmount so leaving the screen mid-toast cannot set state on a
  // component that is already gone.
  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (notificationTimerRef.current) clearTimeout(notificationTimerRef.current);
    },
    [],
  );

  const openRestoreModal = useCallback((item: DeletedInventoryItem) => {
    setRestoreModalItem(item);
    setRestoreQuantityInput(String(item.quantity > 0 ? item.quantity : 1));
  }, []);

  const closeRestoreModal = useCallback(() => {
    setRestoreModalItem(null);
    setRestoreQuantityInput('');
  }, []);

  const handleConfirmRestore = useCallback(async () => {
    if (!restoreModalItem) return;

    const parsed = parseFloat(restoreQuantityInput.replace(',', '.'));
    if (isNaN(parsed) || parsed <= 0) {
      holoAlert(t('home.recentlyDeleted.restoreError'));
      return;
    }
    const clampedQuantity = Math.min(parsed, restoreModalItem.quantity > 0 ? restoreModalItem.quantity : parsed);

    closeRestoreModal();

    const success = await restoreItem(restoreModalItem, clampedQuantity);
    if (success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const translatedName = getTranslatedName(restoreModalItem.name);
      setRestoredNotification(
        t('home.recentlyDeleted.restoredToInventory', {
          name: translatedName,
          quantity: formatWithUnit(clampedQuantity, restoreModalItem.unit),
        })
      );
      if (notificationTimerRef.current) clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = setTimeout(() => setRestoredNotification(null), 3000);
    } else {
      holoAlert(t('home.recentlyDeleted.restoreError'));
    }
  }, [restoreModalItem, restoreQuantityInput, restoreItem, getTranslatedName, formatWithUnit, t, closeRestoreModal]);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={
          isDark
            ? ['#0A0A0A', '#0F0F0F', '#121212']
            : ['#F8FCFF', '#ECF5F7', '#F5F7FA']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-back" size={28} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('home.recentlyDeleted.title')}
          </Text>
          <View style={styles.backButton} />
        </View>

        {/* Content */}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
        >
          {items.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="trash-outline" size={48} color={colors.textSecondary} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {t('home.recentlyDeleted.empty')}
              </Text>
            </View>
          ) : (
            items.map((item) => {
              const productEmoji = item.emoji || getProductIcon(item.name, item.category);
              return (
                <Card key={item.id} style={styles.itemCard} padding={spacing.md}>
                  <View style={styles.itemRow}>
                    <View style={styles.itemLeft}>
                      <HoloEmoji emoji={productEmoji} name={item.name} size={36} style={styles.itemEmoji} />
                      <View style={styles.itemInfo}>
                        <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                          {getTranslatedName(item.name)}
                        </Text>
                        <Text style={[styles.itemAmount, { color: colors.textSecondary }]}>
                          {formatWithUnit(item.quantity, item.unit)}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.restoreBtn, { backgroundColor: colors.deepTurquoise + '20' }]}
                      onPress={() => openRestoreModal(item)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="arrow-undo-outline" size={16} color={colors.deepTurquoise} />
                      <Text style={[styles.restoreText, { color: colors.deepTurquoise }]}>
                        {t('home.recentlyDeleted.returnToFridge')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            })
          )}
        </ScrollView>

        {/* Restored notification */}
        {restoredNotification && (
          <View style={[styles.notification, { backgroundColor: colors.deepTurquoise }]}>
            <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
            <Text style={styles.notificationText}>{restoredNotification}</Text>
          </View>
        )}

        <ScrollArrows {...arrowProps} />
      </SafeAreaView>

      {/* Restore quantity modal */}
      <Modal
        visible={!!restoreModalItem}
        transparent
        animationType="fade"
        onRequestClose={closeRestoreModal}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={closeRestoreModal}
        >
          <TouchableOpacity activeOpacity={1} onPress={() => {}}>
            <View style={[styles.modalContent, { backgroundColor: isDark ? '#1A1A1A' : '#FFFFFF' }]}>
              {restoreModalItem && (
                <>
                  <View style={styles.modalHeader}>
                    <HoloEmoji
                      emoji={restoreModalItem.emoji || getProductIcon(restoreModalItem.name, restoreModalItem.category)}
                      name={restoreModalItem.name}
                      size={40}
                    />
                    <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
                      {getTranslatedName(restoreModalItem.name)}
                    </Text>
                  </View>

                  <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
                    {t('home.recentlyDeleted.restoreQuantityLabel')}
                  </Text>

                  <View style={styles.quantityRow}>
                    <TouchableOpacity
                      style={[styles.quantityBtn, { backgroundColor: colors.deepTurquoise + '20' }]}
                      onPress={() => {
                        const current = parseFloat(restoreQuantityInput.replace(',', '.')) || 1;
                        const step = current <= 1 ? 0.5 : 1;
                        if (current > 0.5) setRestoreQuantityInput(String(Math.round((current - step) * 10) / 10));
                      }}
                    >
                      <Ionicons name="remove" size={20} color={colors.deepTurquoise} />
                    </TouchableOpacity>

                    <TextInput
                      style={[styles.quantityInput, { color: colors.text, borderColor: colors.cardBorder }]}
                      value={restoreQuantityInput}
                      onChangeText={(text) => setRestoreQuantityInput(text.replace(/[^0-9.,]/g, ''))}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                    />

                    <TouchableOpacity
                      style={[styles.quantityBtn, { backgroundColor: colors.deepTurquoise + '20' }]}
                      onPress={() => {
                        if (!restoreModalItem) return;
                        const current = parseFloat(restoreQuantityInput.replace(',', '.')) || 0;
                        const step = current < 1 ? 0.5 : 1;
                        const next = Math.round((current + step) * 10) / 10;
                        if (next <= restoreModalItem.quantity) {
                          setRestoreQuantityInput(String(next));
                        }
                      }}
                    >
                      <Ionicons name="add" size={20} color={colors.deepTurquoise} />
                    </TouchableOpacity>
                  </View>

                  {restoreModalItem.quantity > 1 ? (
                    <Text style={[styles.maxHint, { color: colors.textSecondary }]}>
                      {t('home.recentlyDeleted.restoreMaxHint', {
                        max: formatWithUnit(restoreModalItem.quantity, restoreModalItem.unit),
                      })}
                    </Text>
                  ) : null}

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={[styles.modalBtn, styles.modalCancelBtn, { borderColor: colors.cardBorder }]}
                      onPress={closeRestoreModal}
                    >
                      <Text style={[styles.modalBtnText, { color: colors.textSecondary }]}>
                        {t('home.recentlyDeleted.restoreCancel')}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.modalBtn, styles.modalConfirmBtn, { backgroundColor: colors.deepTurquoise }]}
                      onPress={handleConfirmRestore}
                    >
                      <Ionicons name="arrow-undo-outline" size={16} color="#FFFFFF" />
                      <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                        {t('home.recentlyDeleted.restoreConfirm')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 18,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    gap: spacing.md,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 15,
    textAlign: 'center',
  },
  itemCard: {
    marginBottom: spacing.sm,
    borderRadius: 16,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  itemEmoji: {
    marginRight: spacing.sm,
  },
  itemInfo: {
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '500',
  },
  itemAmount: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
  },
  restoreText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
  },
  notification: {
    position: 'absolute',
    bottom: spacing.xl * 2,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
  },
  notificationText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalContent: {
    width: '100%',
    minWidth: 300,
    borderRadius: 20,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  modalTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    flex: 1,
  },
  modalLabel: {
    ...textStyles.caption,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  quantityBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityInput: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 26,
    width: 100,
    height: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 0,
  },
  maxHint: {
    ...textStyles.caption,
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  modalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
  },
  modalCancelBtn: {
    borderWidth: 1,
  },
  modalConfirmBtn: {},
  modalBtnText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
});
