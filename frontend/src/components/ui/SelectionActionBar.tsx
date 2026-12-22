/**
 * Selection Action Bar - Apple 2026 Style
 * Single centered delete button, no container bar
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import * as Haptics from 'expo-haptics';

interface SelectionActionBarProps {
  selectedCount: number;
  onDelete: () => void;
  visible: boolean;
  isDeleting?: boolean;
}

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selectedCount,
  onDelete,
  visible,
  isDeleting = false,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // Animation values
  const translateY = useRef(new Animated.Value(100)).current;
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
          toValue: 100,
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

  const handleDelete = () => {
    if (selectedCount > 0 && !isDeleting) {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
      onDelete();
    }
  };

  if (!visible) return null;

  const isDisabled = selectedCount === 0 || isDeleting;
  
  // Show count only when > 1
  const buttonLabel = selectedCount > 1 
    ? `${t('selection.delete', 'Delete')} (${selectedCount})`
    : t('selection.delete', 'Delete');

  return (
    <Animated.View
      style={[
        styles.container,
        {
          paddingBottom: Math.max(insets.bottom -15),
          transform: [{ translateY }],
          opacity,
        },
      ]}
    >
      {/* Delete button */}
      <View style={styles.buttonWrapper}>
        <TouchableOpacity
          onPress={handleDelete}
          disabled={isDisabled}
          activeOpacity={0.7}
          style={[
            styles.deleteButton,
            {
              backgroundColor: isLight 
                ? 'rgba(245, 245, 245, 0.95)' 
                : 'rgba(45, 45, 45, 0.95)',
              borderColor: isLight 
                ? 'rgba(255, 59, 48, 0.35)' 
                : 'rgba(255, 59, 48, 0.5)',
            },
            isDisabled && [
              styles.deleteButtonDisabled,
              {
                backgroundColor: isLight 
                  ? 'rgba(245, 245, 245, 0.95)' 
                  : 'rgba(50, 50, 50, 0.9)',
                borderColor: isLight 
                  ? 'rgba(200, 200, 200, 0.25)' 
                  : 'rgba(100, 100, 100, 0.2)',
              },
            ],
          ]}
        >
          <Text style={[
            styles.deleteButtonText,
            { color: isDisabled ? (isLight ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.3)') : '#FF3B30' },
          ]}>
            {isDeleting ? '...' : buttonLabel}
          </Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonWrapper: {
    zIndex: 1,
  },
  deleteButton: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 14,
    minWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    elevation: Platform.OS === 'android' ? 0 : 4,
  },
  deleteButtonDisabled: {
    elevation: Platform.OS === 'android' ? 0 : 1,
  },
  deleteButtonText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  deleteButtonTextDisabled: {
    opacity: 0.5,
  },
});
