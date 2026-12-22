/**
 * Holo Launch Screen (Greeting Page)
 * Full-page greeting screen shown on app launch.
 * Uses the EXACT same UI as HoloScanLoadingOverlay (1:1 match), only text differs.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { ScreenBackground } from './ScreenBackground';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { spacing, textStyles } from '@/theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PROGRESS_BAR_WIDTH = SCREEN_WIDTH - spacing['2xl'] * 2;

// Progress stages for launch greeting (same timing structure as scan loading)
const LAUNCH_STAGES = [
  { target: 20, labelKey: 'launch.stages.loadingSettings', fallback: 'Loading your settings...' },
  { target: 55, labelKey: 'launch.stages.syncingHome', fallback: 'Syncing your home...' },
  { target: 90, labelKey: 'launch.stages.almostReady', fallback: 'Almost ready...' },
  { target: 100, labelKey: 'launch.stages.almostReady', fallback: 'Almost ready...' },
];

interface HoloLaunchScreenProps {
  /** Whether the launch screen is visible */
  visible: boolean;
  /** Current progress (0-100) - if not provided, uses indeterminate animation */
  progress?: number;
  /** Current stage index (0-3) for stage label */
  stageIndex?: number;
  /** Whether this is a returning user */
  isReturningUser?: boolean;
  /** Called when fade-out animation completes */
  onFadeComplete?: () => void;
}

export const HoloLaunchScreen: React.FC<HoloLaunchScreenProps> = ({
  visible,
  progress,
  stageIndex = 0,
  isReturningUser = false,
  onFadeComplete,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  
  // Track current language to force re-render when language changes during init
  const [currentLanguage, setCurrentLanguage] = useState(i18n.language);
  
  // Listen for language changes to ensure translations update during launch
  useEffect(() => {
    const handleLanguageChange = (lng: string) => {
      setCurrentLanguage(lng);
    };
    
    i18n.on('languageChanged', handleLanguageChange);
    return () => {
      i18n.off('languageChanged', handleLanguageChange);
    };
  }, []);
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  // Animation values
  const progressAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const stageAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const shimmerAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const reduceMotion = useReduceMotion();

  // Current stage for indeterminate mode
  const [currentStage, setCurrentStage] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // Handle fade out when visibility changes - with guaranteed unmount
  useEffect(() => {
    if (!visible && !dismissed) {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        onFadeComplete?.();
        setDismissed(true);
      });

      // Hard timeout: unmount even if animation callback doesn't fire
      const safetyTimer = setTimeout(() => {
        setDismissed(true);
      }, 500);

      return () => clearTimeout(safetyTimer);
    }
  }, [visible, dismissed]);

  // Start/stop animations based on visibility
  useEffect(() => {
    if (visible) {
      fadeAnim.setValue(1);
      // Reset progress
      progressAnim.setValue(0);
      setCurrentStage(0);

      // If we have real progress, animate to it
      if (typeof progress === 'number') {
        Animated.timing(progressAnim, {
          toValue: progress,
          duration: 300,
          useNativeDriver: false,
        }).start();

        // Update stage based on progress
        for (let i = LAUNCH_STAGES.length - 1; i >= 0; i--) {
          if (progress >= (i === 0 ? 0 : LAUNCH_STAGES[i - 1].target)) {
            setCurrentStage(i);
            break;
          }
        }
      } else {
        // Indeterminate: animate through stages (same timing as scan loading)
        const animateStages = () => {
          stageAnimRef.current = Animated.sequence([
            // Stage 0: 0-20%
            Animated.timing(progressAnim, {
              toValue: 20,
              duration: 1500,
              useNativeDriver: false,
            }),
            // Stage 1: 20-55%
            Animated.timing(progressAnim, {
              toValue: 55,
              duration: 2000,
              useNativeDriver: false,
            }),
            // Stage 2: 55-90%
            Animated.timing(progressAnim, {
              toValue: 90,
              duration: 2500,
              useNativeDriver: false,
            }),
            // Stage 3: 90-95% (hold near end)
            Animated.timing(progressAnim, {
              toValue: 95,
              duration: 3000,
              useNativeDriver: false,
            }),
          ]);

          stageAnimRef.current.start();
        };

        animateStages();

        // Listen to progress changes to update stage label
        const listenerId = progressAnim.addListener(({ value }) => {
          if (value < 20) setCurrentStage(0);
          else if (value < 55) setCurrentStage(1);
          else if (value < 90) setCurrentStage(2);
          else setCurrentStage(3);
        });

        return () => {
          progressAnim.removeListener(listenerId);
        };
      }

      // Shimmer animation for the progress bar; under Reduce Motion it stays off the bar.
      if (!reduceMotion) {
        shimmerAnimRef.current = Animated.loop(
          Animated.timing(shimmerAnim, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: true,
          })
        );
        shimmerAnimRef.current.start();
      }
    } else {
      // Stop animations
      if (stageAnimRef.current) {
        stageAnimRef.current.stop();
        stageAnimRef.current = null;
      }
      if (shimmerAnimRef.current) {
        shimmerAnimRef.current.stop();
        shimmerAnimRef.current = null;
      }
      progressAnim.setValue(0);
      shimmerAnim.setValue(0);
      setCurrentStage(0);
    }

    return () => {
      if (stageAnimRef.current) {
        stageAnimRef.current.stop();
        stageAnimRef.current = null;
      }
      if (shimmerAnimRef.current) {
        shimmerAnimRef.current.stop();
        shimmerAnimRef.current = null;
      }
    };
  }, [visible, progress, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) shimmerAnim.setValue(0);
  }, [reduceMotion, shimmerAnim]);

  // Update progress when prop changes
  useEffect(() => {
    if (visible && typeof progress === 'number') {
      Animated.timing(progressAnim, {
        toValue: progress,
        duration: 300,
        useNativeDriver: false,
      }).start();

      // Update stage
      for (let i = LAUNCH_STAGES.length - 1; i >= 0; i--) {
        if (progress >= (i === 0 ? 0 : LAUNCH_STAGES[i - 1].target)) {
          setCurrentStage(i);
          break;
        }
      }
    }
  }, [progress, visible]);

  if (dismissed) return null;

  const currentStageInfo = LAUNCH_STAGES[currentStage];
  const stageLabel = t(currentStageInfo.labelKey, currentStageInfo.fallback);
  
  // Premium greeting text
  const greetingText = isReturningUser 
    ? t('launch.greetingReturning', 'Welcome back.')
    : t('launch.greetingNew', 'Back to kitchen with Holo.');
  
  // Subtitle text
  const subtitleText = t('launch.subtitle', 'Preparing everything for you');

  // Progress bar width interpolation
  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: [0, PROGRESS_BAR_WIDTH - 8], // Account for padding
    extrapolate: 'clamp',
  });

  // Shimmer translate
  const shimmerTranslate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-100, PROGRESS_BAR_WIDTH + 100],
  });

  return (
    <View style={styles.fullPage} pointerEvents={visible ? "auto" : "none"}>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeAnim }]}>
      <ScreenBackground>
      <View style={styles.content}>
        {/* Holo Hologram Animation - same as scan loading */}
        <View style={styles.hologramContainer}>
          <HoloHologram
            size={160}
            intensity={0.95}
            animationState="thinking"
          />
        </View>

        {/* Main Text - greeting instead of "Holo analyzing your products" */}
        <Text style={[styles.mainText, { color: colors.text }]}>
          {greetingText}
        </Text>

        {/* Progress Bar Container - Glassmorphism (same as scan loading) */}
        <View style={[styles.progressBarContainer, styles.progressBarShadow, { 
          backgroundColor: isLight ? 'rgba(166, 245, 232, 0.25)' : 'rgba(166, 245, 232, 0.12)',
          borderColor: isLight ? 'rgba(166, 245, 232, 0.5)' : 'rgba(166, 245, 232, 0.3)',
        }]}>
          {/* Progress Fill */}
          <Animated.View
            style={[
              styles.progressFill,
              {
                width: progressWidth,
              },
            ]}
          >
            <LinearGradient
              colors={isLight 
                ? ['#32C0B5', '#3DD9CE', '#5EEADF'] 
                : ['#28A89F', '#32C0B5', '#3DD9CE']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.progressFillGradient}
            />
            {/* Shimmer effect */}
            <Animated.View
              style={[
                styles.shimmer,
                {
                  transform: [{ translateX: shimmerTranslate }],
                },
              ]}
            >
              <LinearGradient
                colors={['transparent', 'rgba(255,255,255,0.5)', 'transparent']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.shimmerGradient}
              />
            </Animated.View>
          </Animated.View>
        </View>

        {/* Stage Label - same position as scan loading */}
        <Text style={[styles.stageText, { color: colors.textSecondary }]}>
          {stageLabel}
        </Text>

        {/* Hint Text - subtitle (same position as scan loading hint) */}
        <Text style={[styles.hintText, { color: colors.textSecondary }]}>
          {subtitleText}
        </Text>
      </View>
      </ScreenBackground>
    </Animated.View>
    </View>
  );
};

// Styles copied 1:1 from HoloScanLoadingOverlay for identical appearance
const styles = StyleSheet.create({
  fullPage: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing['2xl'],
  },
  hologramContainer: {
    marginBottom: spacing['2xl'],
  },
  mainText: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  progressBarContainer: {
    width: PROGRESS_BAR_WIDTH,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 4,
    overflow: 'hidden',
  },
  progressBarShadow: {
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 10,
    overflow: 'hidden',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 2,
  },
  progressFillGradient: {
    flex: 1,
    borderRadius: 10,
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 100,
  },
  shimmerGradient: {
    flex: 1,
  },
  stageText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: spacing.md,
  },
  hintText: {
    ...textStyles.caption,
    fontSize: 13,
    textAlign: 'center',
    marginTop: spacing.xl,
    opacity: 0.7,
  },
});

export default HoloLaunchScreen;
