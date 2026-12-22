/**
 * The header sliders menu (references 09/10): Select, Filter, Budget, What you
 * paid, then Clear list after a divider. Each item runs the handler its old
 * control ran; the menu closes first so a confirmation dialog never opens
 * under it.
 */

import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export interface MoreMenuItem {
  key: string;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  destructive?: boolean;
  /** Toggle items show a check when on. */
  active?: boolean;
  /** Gold dot, same as the old locked chips. */
  locked?: boolean;
  /** A divider above this item (Clear list). */
  separator?: boolean;
}

const MODAL_CLOSE_MS = 300;

export interface ShoppingMoreMenuProps {
  visible: boolean;
  items: readonly MoreMenuItem[];
  onClose: () => void;
  /** Distance from the screen bottom when opened from a control low on the screen. */
  bottom?: number;
  /** Drop down from a header control: the menu's top edge and right edge. */
  anchor?: { top: number; right: number };
  testID?: string;
}

export const ShoppingMoreMenu: React.FC<ShoppingMoreMenuProps> = ({ visible, items, onClose, bottom, anchor, testID = 'shopping-more-menu' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('shoppingV3.bubbles.close')} testID={`${testID}-backdrop`}>
        <View style={[styles.anchor, anchor ? { top: anchor.top, right: anchor.right } : bottom != null ? { bottom } : { top: insets.top + spacing['4xl'] + spacing.base }]}>
          {/* Solid under the items; this layer covers Android, where Card keeps its glass fill. */}
          <View style={[styles.panel, { backgroundColor: colors.surface }]} testID={`${testID}-panel`}>
            <Card style={[styles.menu, { backgroundColor: colors.surface }]} padding={spacing.xs}>
              <View testID={testID}>
                {items.map((item, i) => (
                  <React.Fragment key={item.key}>
                  {item.separator ? <View style={[styles.separator, { backgroundColor: colors.divider }]} testID={`${testID}-separator`} /> : null}
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      // iOS drops a modal presented while this one is still closing.
                      setTimeout(item.onPress, Platform.OS === 'ios' ? MODAL_CLOSE_MS : 0);
                    }}
                    accessibilityRole="menuitem"
                    accessibilityState={item.active != null ? { checked: item.active } : undefined}
                    style={[styles.item, i < items.length - 1 && !items[i + 1].separator && [styles.divider, { borderColor: colors.divider }]]}
                    testID={`${testID}-${item.key}`}
                  >
                    <Ionicons name={item.icon} size={18} color={item.destructive ? colors.critical : colors.textSecondary} />
                    <Text style={[styles.label, { color: item.destructive ? colors.critical : colors.text }]}>{item.label}</Text>
                    {item.locked ? <View style={[styles.lockDot, { backgroundColor: colors.gold }]} /> : null}
                    {item.active ? <Ionicons name="checkmark" size={16} color={colors.deepTurquoise} /> : null}
                  </TouchableOpacity>
                  </React.Fragment>
                ))}
              </View>
            </Card>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  anchor: { position: 'absolute', right: spacing.base, left: spacing['4xl'], alignItems: 'flex-end' },
  panel: { borderRadius: borderRadius.large },
  menu: { minWidth: 240, maxWidth: 320 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth },
  separator: { height: StyleSheet.hairlineWidth, marginVertical: spacing.xs, marginHorizontal: spacing.md },
  label: { ...textStyles.body, fontSize: 15, flex: 1, marginLeft: spacing.md },
  lockDot: { width: 6, height: 6, borderRadius: 3, marginRight: spacing.sm },
});
