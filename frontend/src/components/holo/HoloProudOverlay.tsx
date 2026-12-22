/**
 * Holo Proud of You Overlay
 * Full-screen celebration shown when user saves a recipe to My Recipes.
 * Matches the app's existing celebration design with confetti, Holo hologram,
 * encouraging message, and gradient progress bar.
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  Dimensions,
  TouchableWithoutFeedback,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { HoloHologram } from '@/components/holo/HoloHologram';

const { width: SW, height: SH } = Dimensions.get('window');
const AUTO_DISMISS_MS = 4500;

const CONFETTI_COUNT = 22;
const CONFETTI_COLORS = ['#FFD700', '#32C0B5', '#FF6B8A', '#A6F5E8', '#FF9F43', '#7B61FF', '#FF4D6D', '#4ECDC4'];

const ConfettiParticle: React.FC<{ index: number; visible: boolean }> = ({ index, visible }) => {
  const translateY = useRef(new Animated.Value(-30)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    const startX = (Math.random() - 0.5) * SW * 0.95;
    const endX = startX + (Math.random() - 0.5) * 120;
    translateX.setValue(startX);

    const delay = index * 45 + Math.random() * 300;
    const duration = 2200 + Math.random() * 1800;

    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 200, delay, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: duration - 400, delay: 800, useNativeDriver: true }),
      ]),
      Animated.timing(translateY, { toValue: SH * 0.7, duration, delay, useNativeDriver: true }),
      Animated.timing(translateX, { toValue: endX, duration, delay, useNativeDriver: true }),
      Animated.timing(rotate, { toValue: Math.random() * 4 - 2, duration, delay, useNativeDriver: true }),
    ]).start();
  }, [visible]);

  const rotateStr = rotate.interpolate({ inputRange: [-2, 2], outputRange: ['-180deg', '180deg'] });
  const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
  const size = 6 + Math.random() * 8;
  const isRect = index % 3 !== 0;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        width: size,
        height: isRect ? size * 1.8 : size,
        borderRadius: isRect ? size / 4 : size / 2,
        backgroundColor: color,
        opacity,
        transform: [{ translateX }, { translateY }, { rotate: rotateStr }],
      }}
    />
  );
};

interface HoloProudOverlayProps {
  visible: boolean;
  onDismiss: () => void;
}

export const HoloProudOverlay: React.FC<HoloProudOverlayProps> = ({ visible, onDismiss }) => {
  const { t } = useTranslation();

  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(0.85)).current;
  const progressWidth = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      contentOpacity.setValue(0);
      contentScale.setValue(0.85);
      progressWidth.setValue(0);

      Animated.parallel([
        Animated.spring(contentScale, { toValue: 1, useNativeDriver: true, tension: 50, friction: 8 }),
        Animated.timing(contentOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      ]).start();

      Animated.timing(progressWidth, {
        toValue: 1,
        duration: AUTO_DISMISS_MS - 500,
        delay: 300,
        useNativeDriver: false,
      }).start();

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }

      dismissTimer.current = setTimeout(() => onDismiss(), AUTO_DISMISS_MS);
    }

    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [visible]);

  if (!visible) return null;

  const barWidth = progressWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <TouchableWithoutFeedback onPress={onDismiss}>
        <View style={styles.container}>
          {/* Background */}
          <LinearGradient
            colors={['#0A1A1F', '#0D2B2E', '#0A1A1F'] as const}
            style={StyleSheet.absoluteFill}
          />

          {/* Confetti */}
          <View style={styles.confettiContainer} pointerEvents="none">
            {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
              <ConfettiParticle key={i} index={i} visible={visible} />
            ))}
          </View>

          {/* Main Content */}
          <Animated.View style={[styles.content, { opacity: contentOpacity, transform: [{ scale: contentScale }] }]}>
            {/* Holo with glow */}
            <View style={styles.holoContainer}>
              <View style={styles.glowOuter} />
              <View style={styles.glowInner} />
              <HoloHologram size={140} intensity={1} animationState="talking" imageSource={require('@/assets/holo/holo_chef.png')} />
            </View>

            {/* Title */}
            <Text style={styles.title}>
              {t('holoProud.title', 'Holo proud of you!')}
            </Text>

            {/* Message */}
            <Text style={styles.message}>
              {t('holoProud.message', 'You are a chef! You made a masterpiece!')}
            </Text>

            {/* Progress Bar */}
            <View style={styles.progressContainer}>
              <View style={styles.progressTrack}>
                <Animated.View style={[styles.progressBar, { width: barWidth }]}>
                  <LinearGradient
                    colors={['#FF4D4D', '#FF9F43', '#FFD700', '#4ECDC4'] as const}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.progressGradient}
                  />
                </Animated.View>
              </View>
            </View>
          </Animated.View>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confettiContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  holoContainer: {
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 32,
  },
  glowOuter: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(50, 192, 181, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.15)',
  },
  glowInner: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.25)',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 10,
  },
  message: {
    fontSize: 16,
    fontWeight: '500',
    color: '#A6F5E8',
    textAlign: 'center',
    marginBottom: 40,
  },
  progressContainer: {
    width: '100%',
    paddingHorizontal: 20,
  },
  progressTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 5,
    overflow: 'hidden',
  },
  progressGradient: {
    flex: 1,
    borderRadius: 5,
  },
});
