/**
 * Selection Mode Header - Apple 2026 Style
 * Floating glass pill with stronger blur + hairline border
 * Center label heavier, side actions aligned baseline
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';

interface SelectionModeHeaderProps {
  selectedCount: number;
  totalCount: number;
  isAllSelected: boolean;
  onCancel: () => void;
  onSelectAll: () => void;
  visible: boolean;
}

export const SelectionModeHeader: React.FC<SelectionModeHeaderProps> = ({
  selectedCount,
  totalCount,
  isAllSelected,
  onCancel,
  onSelectAll,
  visible,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // Animation values
  const translateY = useRef(new Animated.Value(-100)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 65,
          friction: 11,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -100,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
      }
  }, [visible, translateY, opacity]);

  if (!visible) return null;

  // Dynamic: "Select all" when nothing/partial selected, "Deselect all" when all selected
  const showDeselectAll = selectedCount > 0 && isAllSelected;
  const selectAllLabel = showDeselectAll
    ? t('selection.deselectAll', 'Deselect all')
    : t('selection.selectAll', 'Select all');

  const headerContent = (
    <View style={styles.content}>
      {/* Cancel - Left */}
      <TouchableOpacity
        onPress={onCancel}
        style={styles.sideButton}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        activeOpacity={0.6}
      >
        <Text style={[styles.sideButtonText, { color: colors.textSecondary }]}>
          {t('selection.cancel', 'Cancel')}
        </Text>
      </TouchableOpacity>

      {/* Selected Count - Center (heavier weight) */}
      <View style={styles.centerContainer}>
        <Text style={[styles.countText, { color: colors.text }]}>
          {t('selection.selected', 'Selected')} · {selectedCount}
        </Text>
      </View>

      {/* Select All / Deselect All - Right */}
        <TouchableOpacity
          onPress={onSelectAll}
        style={[styles.sideButton, styles.sideButtonRight]}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        activeOpacity={0.6}
        >
        <Text style={[styles.sideButtonText, { color: colors.deepTurquoise }]}>
          {selectAllLabel}
        </Text>
        </TouchableOpacity>
    </View>
  );

  return (
    <Animated.View
          style={[
        styles.container,
        {
          paddingTop: insets.top + 8,
          transform: [{ translateY }],
          opacity,
        },
          ]}
    >
      <View style={[
        styles.headerWrapper,
        {
          shadowColor: isLight ? '#000' : '#000',
          shadowOpacity: isLight ? 0.08 : 0.2,
        }
      ]}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={95}
            tint={isLight ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'}
            style={styles.blurContainer}
          >
            <View style={[
              styles.glassBackground,
              {
                backgroundColor: isLight 
                  ? 'rgba(255, 255, 255, 0.78)' 
                  : 'rgba(36, 36, 40, 0.78)',
                borderColor: isLight 
                  ? 'rgba(0, 0, 0, 0.06)' 
                  : 'rgba(255, 255, 255, 0.1)',
              }
            ]}>
              {headerContent}
            </View>
          </BlurView>
        ) : (
          <View style={[
            styles.androidContainer,
            {
              backgroundColor: isLight 
                ? 'rgba(255, 255, 255, 0.97)' 
                : 'rgba(30, 30, 34, 0.97)',
              borderColor: isLight 
                ? 'rgba(0, 0, 0, 0.08)' 
                : 'rgba(255, 255, 255, 0.1)',
            }
          ]}>
            {headerContent}
          </View>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    paddingHorizontal: 16,
  },
  headerWrapper: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 10,
    elevation: 5,
  },
  blurContainer: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  glassBackground: {
    borderRadius: 16,
    borderWidth: 1,
  },
  androidContainer: {
    borderRadius: 16,
    borderWidth: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 46,
  },
  sideButton: {
    minWidth: 65,
    alignItems: 'flex-start',
  },
  sideButtonRight: {
    alignItems: 'flex-end',
  },
  sideButtonText: {
    fontSize: 15,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  countText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
});
