/**
 * Undo Toast - Apple Style Glassmorphism
 * Compact glass toast/snackbar for deletion feedback with Undo action
 * Auto-dismisses after 5 seconds
 */

import React, { useEffect, useRef, useCallback } from 'react';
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
import { spacing } from '@/theme';
import * as Haptics from 'expo-haptics';

const AUTO_DISMISS_DURATION = 5000; // 5 seconds

interface UndoToastProps {
  visible: boolean;
  deletedCount: number;
  onUndo: () => void;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  visible,
  deletedCount,
  onUndo,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // Animation values
  const translateY = useRef(new Animated.Value(100)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<NodeJS.Timeout | null>(null);

  const dismiss = useCallback(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 100,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onDismiss();
    });
  }, [translateY, opacity, onDismiss]);

  useEffect(() => {
    if (visible) {
      // Clear any existing timer
      if (dismissTimer.current) {
        clearTimeout(dismissTimer.current);
      }

      // Animate in
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 80,
          friction: 12,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      // Set auto-dismiss timer
      dismissTimer.current = setTimeout(() => {
        dismiss();
      }, AUTO_DISMISS_DURATION);
    } else {
      // Clear timer on hide
      if (dismissTimer.current) {
        clearTimeout(dismissTimer.current);
        dismissTimer.current = null;
      }
    }

    return () => {
      if (dismissTimer.current) {
        clearTimeout(dismissTimer.current);
      }
    };
  }, [visible, translateY, opacity, dismiss]);

  const handleUndo = () => {
    // Clear timer
    if (dismissTimer.current) {
      clearTimeout(dismissTimer.current);
      dismissTimer.current = null;
    }

    // Haptic feedback
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    // Animate out then call undo
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 100,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onUndo();
    });
  };

  if (!visible) return null;

  const toastContent = (
    <View style={styles.content}>
      {/* Message */}
      <Text style={[styles.messageText, { color: colors.text }]}>
        {t('selection.deletedItems', 'Deleted {{count}} items', { count: deletedCount })}
      </Text>

      {/* Undo Button */}
      <TouchableOpacity
        onPress={handleUndo}
        activeOpacity={0.7}
        style={styles.undoButton}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>
          {t('selection.undo', 'Undo')}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <Animated.View
      style={[
        styles.container,
        {
          bottom: insets.bottom + 16,
          transform: [{ translateY }],
          opacity,
        },
      ]}
    >
      <View style={styles.toastWrapper}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={80}
            tint={isLight ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'}
            style={styles.blurContainer}
          >
            <View style={[
              styles.glassBackground,
              {
                backgroundColor: isLight 
                  ? 'rgba(255, 255, 255, 0.75)' 
                  : 'rgba(50, 50, 55, 0.75)',
                borderColor: isLight 
                  ? 'rgba(255, 255, 255, 0.5)' 
                  : 'rgba(255, 255, 255, 0.1)',
              }
            ]}>
              {toastContent}
            </View>
          </BlurView>
        ) : (
          <View style={[
            styles.androidContainer,
            {
              backgroundColor: isLight 
                ? 'rgba(255, 255, 255, 0.95)' 
                : 'rgba(45, 45, 50, 0.95)',
            }
          ]}>
            {toastContent}
          </View>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 200,
  },
  toastWrapper: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  blurContainer: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  glassBackground: {
    borderRadius: 14,
    borderWidth: 0.5,
  },
  androidContainer: {
    borderRadius: 14,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  messageText: {
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  undoButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  undoText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
