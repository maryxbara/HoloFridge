/**
 * Selection Badge - Apple 2026 Style
 * Ultra-subtle 20px circular selection indicator
 * Unselected: hairline border only, no fill
 * Selected: glassy accent fill + crisp checkmark
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';

interface SelectionBadgeProps {
  selected: boolean;
  visible: boolean;
}

export const SelectionBadge: React.FC<SelectionBadgeProps> = ({
  selected,
  visible,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  
  // Animation values
  const scale = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;

  // Badge appear animation: pop 0.92 -> 1.0 with spring
  useEffect(() => {
    if (visible) {
      scale.setValue(0.92);
      Animated.spring(scale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 200,
        friction: 12,
      }).start();
    } else {
      Animated.timing(scale, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, scale]);

  // Checkmark animation
  useEffect(() => {
    if (selected && visible) {
      Animated.spring(checkScale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 200,
        friction: 10,
      }).start();
    } else {
      Animated.timing(checkScale, {
        toValue: 0,
        duration: 80,
        useNativeDriver: true,
      }).start();
    }
  }, [selected, visible, checkScale]);

  // Ring fade animation (120-180ms)
  useEffect(() => {
    Animated.timing(ringOpacity, {
      toValue: visible ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [visible, ringOpacity]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [{ scale }],
          opacity: ringOpacity,
        },
      ]}
    >
      {/* Unselected state: ultra-subtle hairline circle, no fill */}
      {!selected && (
        <View style={[
          styles.unselectedBadge,
          {
            borderColor: isLight 
              ? 'rgba(0, 0, 0, 0.18)' 
              : 'rgba(255, 255, 255, 0.25)',
          }
        ]} />
      )}

      {/* Selected state: glassy accent fill + crisp checkmark */}
      {selected && (
        <View style={[
          styles.selectedBadge,
          { 
            backgroundColor: colors.deepTurquoise,
            // Subtle inner glow
            shadowColor: colors.deepTurquoise,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.4,
            shadowRadius: 4,
          }
        ]}>
          {/* Glass overlay for premium depth */}
          <View style={styles.glassOverlay} />
          <Animated.View style={[
            styles.checkContainer,
            { transform: [{ scale: checkScale }] }
          ]}>
            <Ionicons 
              name="checkmark" 
              size={13} 
              color="#FFFFFF" 
            />
          </Animated.View>
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    // Aligned to card padding grid (same inset as content padding)
    top: 8,
    left: 8,
    zIndex: 10,
    width: 20,
    height: 20,
  },
  unselectedBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    // No fill - just hairline border
    backgroundColor: 'transparent',
  },
  selectedBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    elevation: 2,
  },
  glassOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 10,
  },
  checkContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
