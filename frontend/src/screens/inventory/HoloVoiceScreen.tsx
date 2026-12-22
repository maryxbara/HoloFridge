/**
 * Holo Voice Screen
 * Full-page voice input screen for adding items by voice
 * Flow: record -> transcribe -> parse -> navigate to MultiScanResultsScreen for review
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Animated,
  Easing,
  Platform,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from '@/services/voiceAudio';
import * as FileSystem from 'expo-file-system/legacy';
import { useNavigation, useRoute, RouteProp, useIsFocused } from '@react-navigation/native';

import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { spacing, textStyles } from '@/theme';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useScanStore, AddItemDraft, MultiScanResult } from '@/store/useScanStore';
import {
  parseLimitError,
  limitRefusalMessage,
  toLimitAwareError,
  LimitRefusedError,
  isLimitRefusedError,
} from '@/services/limitErrorToast';
import { INVENTORY_LOCATIONS, INVENTORY_CATEGORIES } from '@/config/constants';

type HoloVoiceRouteParams = {
  HoloVoice: { mode?: 'shopping' | 'consume'; append?: boolean; appendTo?: 'RecipeDetail' } | undefined;
};
import { getProductCategory } from '@/utils/productDetection';
import { usedDraftsFromScan } from '@/utils/usedIngredientDrafts';
import { handBackUsedDrafts } from '@/components/inventory/useUsedIngredientsAddMore';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PROGRESS_BAR_WIDTH = SCREEN_WIDTH - spacing['2xl'] * 2;

/** Shorter than one spoken word; nothing to transcribe. */
const MIN_RECORDING_MS = 500;
/**
 * A recording stops on its own here. Thirty seconds of speech is a long list
 * of groceries, and its transcript still fits the parse call's 1,500-token input.
 */
const MAX_RECORDING_SECONDS = 30;

function clockText(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}
/** Base64 length of an AAC file that holds only its header, no audio frames. */
const MIN_AUDIO_BASE64_LENGTH = 1024;

// Voice states - simplified flow
type VoiceState = 
  | 'idle'
  | 'listening' 
  | 'understanding' 
  | 'error'
  | 'permission_denied';

// State labels for different voice states
const STATE_LABELS: Record<VoiceState, { labelKey: string; fallback: string }> = {
  idle: { labelKey: 'voice.states.tapToStart', fallback: 'Tap to start' },
  listening: { labelKey: 'voice.states.listening', fallback: 'Holo is listening...' },
  understanding: { labelKey: 'voice.states.understanding', fallback: 'Holo is understanding...' },
  error: { labelKey: 'voice.states.error', fallback: 'Something went wrong' },
  permission_denied: { labelKey: 'voice.states.permissionDenied', fallback: 'Microphone access required' },
};

interface HoloVoiceScreenProps {
  onClose?: () => void;
  onItemsAdded?: (count: number) => void;
}

export const HoloVoiceScreen: React.FC<HoloVoiceScreenProps> = ({
  onClose,
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<HoloVoiceRouteParams, 'HoloVoice'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  
  const isShoppingMode = route.params?.mode === 'shopping';
  // Update inventory → Voice: what was said is what was used.
  const isConsumeMode = route.params?.mode === 'consume';
  // "Add more" on an open Used Ingredients preview: add to it instead of opening a new one.
  const appendToPreview = route.params?.append === true;
  const appendTarget = route.params?.appendTo;
  
  const { session } = useAuthStore();
  const { language } = useLanguageStore();
  const setMultiScanResult = useScanStore((state) => state.setMultiScanResult);

  // Voice state
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const isFocused = useIsFocused();
  const reduceMotion = useReduceMotion();
  
  // Recording ref
  const recordingRef = useRef<Audio.Recording | null>(null);
  
  // Animation values
  const progressAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
      }
    };
  }, []);

  // Pulse animation for listening state; under Reduce Motion the mic rests at 1.
  useEffect(() => {
    if (voiceState === 'listening' && !reduceMotion) {
      if (!isFocused) return;
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [voiceState, pulseAnim, isFocused, reduceMotion]);

  // Recording clock: one tick a second while listening on screen
  useEffect(() => {
    if (voiceState !== 'listening' || !isFocused) return;
    const tick = setInterval(() => {
      setElapsedSeconds((s) => Math.min(s + 1, MAX_RECORDING_SECONDS));
    }, 1000);
    return () => clearInterval(tick);
  }, [voiceState, isFocused]);

  // Progress animation: the bar is the recording clock, and holds while Holo understands
  useEffect(() => {
    const showsClock = voiceState === 'listening' || voiceState === 'understanding';
    Animated.timing(progressAnim, {
      toValue: showsClock ? (elapsedSeconds / MAX_RECORDING_SECONDS) * 100 : 0,
      duration: voiceState === 'listening' ? 1000 : 400,
      easing: voiceState === 'listening' ? Easing.linear : undefined,
      useNativeDriver: false,
    }).start();
  }, [voiceState, elapsedSeconds, progressAnim]);

  // Shimmer animation; under Reduce Motion it stays off the bar.
  useEffect(() => {
    if (reduceMotion) {
      shimmerAnim.setValue(0);
      return;
    }
    if ((voiceState === 'listening' || voiceState === 'understanding') && isFocused) {
      const shimmer = Animated.loop(
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        })
      );
      shimmer.start();
      return () => shimmer.stop();
    }
  }, [voiceState, shimmerAnim, isFocused, reduceMotion]);

  // Open settings for permission
  const openSettings = useCallback(() => {
    if (Platform.OS === 'ios') {
      Linking.openURL('app-settings:');
    } else {
      Linking.openSettings();
    }
  }, []);

  // Start recording
  const startRecording = useCallback(async () => {
    if (isProcessing) return;
    
    try {
      if (Platform.OS === 'web') {
        setErrorMessage(t('inventory.voice.notSupportedWeb', 'Voice input is not supported on web.'));
        setVoiceState('error');
        return;
      }

      setIsProcessing(true);
      
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        setErrorMessage(t('voice.permissionDeniedMessage', 'Please allow microphone access to use voice input.'));
        setVoiceState('permission_denied');
        setIsProcessing(false);
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      recordingRef.current = recording;
      setElapsedSeconds(0);
      setVoiceState('listening');
      setIsProcessing(false);
      
    } catch (error: any) {
      console.error('[HoloVoiceScreen] Failed to start recording:', error);
      setErrorMessage(t('inventory.voice.startFailed', 'Failed to start recording.'));
      setVoiceState('error');
      setIsProcessing(false);
    }
  }, [t, isProcessing]);

  // Stop recording and transcribe
  const stopRecording = useCallback(async (): Promise<string | null> => {
    if (!recordingRef.current) return null;

    try {
      // Read before stopping: the status is gone once the recording unloads.
      const status = await recordingRef.current.getStatusAsync().catch(() => null);
      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      if (!uri) {
        throw new Error('No recording URI');
      }

      const base64Audio = await FileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
      });

      // A tap-and-tap-again recording is a header with no frames; the
      // transcriber rejects it as undecodable, which reads as a failure when
      // nothing was said. It is silence, and it never leaves the device.
      const tooShort = (status?.durationMillis ?? 0) < MIN_RECORDING_MS;
      if (!base64Audio || tooShort || base64Audio.length < MIN_AUDIO_BASE64_LENGTH) {
        throw new Error(t('holo.alerts.noSpeechDetected', 'No speech detected.'));
      }

      setVoiceState('understanding');

      const sttResponse = await apiClient.post<{ text: string }>(
        '/api/voice/stt',
        { audio: base64Audio, language },
        session?.access_token,
        undefined,
        { userAction: true }
      );

      // A failed request and a successful one carrying no transcript are
      // different things and read differently to the user: the service answers
      // 200 with an empty string when a provider heard nothing, so only that is
      // silence. Anything else is a transcription failure.
      if (!sttResponse.success) {
        throw toLimitAwareError(
          sttResponse,
          t('holo.alerts.transcriptionFailed', 'Failed to transcribe audio. Please try again.')
        );
      }

      const transcribedText = sttResponse.data?.text?.trim() ?? '';
      if (!transcribedText) {
        throw new Error(t('holo.alerts.noSpeechDetected', 'No speech detected.'));
      }

      return transcribedText;
      
    } catch (error: any) {
      console.error('[HoloVoiceScreen] Recording error:', error);
      throw error;
    }
  }, [session, language, t]);

  // Parse transcript into AddItemDraft format for MultiScanResultsScreen
  const parseTranscriptToItems = useCallback(async (transcript: string): Promise<AddItemDraft[]> => {
    try {
      const response = await apiClient.post<{ items: Array<{
        name?: string;
        quantity?: number;
        unit?: string;
        location?: string;
        category?: string;
        expiration_date?: string;
        price_per_unit?: number;
        confidence?: number;
      }> }>(
        '/api/voice/parse-items',
        { 
          transcript, 
          language,
          locations: Object.values(INVENTORY_LOCATIONS),
          categories: [...Object.values(INVENTORY_CATEGORIES)],
        },
        session?.access_token,
        30000,
        { userAction: true }
      );

      if (response.success && response.data?.items && response.data.items.length > 0) {
        // Limit to 10 items maximum
        const items = response.data.items.slice(0, 10);
        return items.map((item, index) => ({
          id: `voice-${Date.now()}-${index}`,
          name: item.name || transcript,
          quantity_value: item.quantity || 1,
          unit: item.unit || 'pcs',
          location: (item.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm') || 'fridge',
          category: item.category || INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
          expiration_date: item.expiration_date || null,
          price_per_unit: item.price_per_unit || null,
          confidence: Math.max(item.confidence || 0.95, 0.90), // Minimum 90%, target 95%+
          status: 'recognized' as const,
          selected: true,
          evidence_text: transcript,
        }));
      }
      
      // A refusal is not an empty answer. The toast has already named the spent
      // allowance, so the fallback is skipped and the flow stops here instead of
      // adding the item anyway and making the limit look unenforced.
      const refusal =
        response.limitError ?? parseLimitError({ error: response.errorCode, code: response.code });
      if (refusal) {
        throw new LimitRefusedError(
          limitRefusalMessage(refusal) ?? t('voice.states.error', 'Something went wrong'),
          refusal
        );
      }

      // Fallback: create single item from transcript (API returned empty)
      console.log('[HoloVoiceScreen] API returned no items, using fallback');
      const fallbackDetected = getProductCategory(transcript);
      return [{
        id: `voice-${Date.now()}-0`,
        name: transcript,
        quantity_value: 1,
        unit: 'pcs',
        location: (fallbackDetected.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm') || 'fridge',
        category: fallbackDetected.category,
        confidence: 0.90,
        status: 'recognized' as const,
        selected: true,
        evidence_text: transcript,
      }];
      
    } catch (error) {
      if (isLimitRefusedError(error)) throw error;
      console.error('[HoloVoiceScreen] Parse error:', error);
      const errorDetected = getProductCategory(transcript);
      return [{
        id: `voice-${Date.now()}-0`,
        name: transcript,
        quantity_value: 1,
        unit: 'pcs',
        location: (errorDetected.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm') || 'fridge',
        category: errorDetected.category,
        confidence: 0.90,
        status: 'recognized' as const,
        selected: true,
        evidence_text: transcript,
      }];
    }
  }, [session, language, t]);

  const setTargetMode = useScanStore((state) => state.setTargetMode);
  const setCaptureSource = useScanStore((state) => state.setCaptureSource);

  // Navigate to MultiScanResultsScreen with parsed items
  const navigateToResults = useCallback((drafts: AddItemDraft[]) => {
    if (isConsumeMode) {
      if (onClose) onClose();
      if (appendToPreview) handBackUsedDrafts(navigation, appendTarget, usedDraftsFromScan(drafts));
      else navigation.replace('UsedIngredients', { drafts: usedDraftsFromScan(drafts) });
      return;
    }
    const result: MultiScanResult = {
      drafts,
      actions: [],
      errors: [],
    };
    setTargetMode(isShoppingMode ? 'shopping' : 'inventory');
    setCaptureSource('voice');
    setMultiScanResult(result);
    
    if (onClose) {
      onClose();
    }
    navigation.navigate('MultiScanResults');
  }, [setMultiScanResult, setTargetMode, setCaptureSource, navigation, onClose, isShoppingMode, isConsumeMode, appendToPreview, appendTarget]);

  // Main voice button handler
  const handleVoiceButtonPress = useCallback(async () => {
    if (isProcessing) return;
    
    if (voiceState === 'idle') {
      await startRecording();
    } else if (voiceState === 'listening') {
      setIsProcessing(true);
      try {
        const transcript = await stopRecording();
        if (!transcript) {
          setErrorMessage(t('holo.alerts.noSpeechDetected', 'No speech detected.'));
          setVoiceState('error');
          setIsProcessing(false);
          return;
        }

        // Parse transcript into items and navigate to results screen
        const parsedDrafts = await parseTranscriptToItems(transcript);
        // This screen stays mounted behind the results screen, so the state has
        // to settle before leaving — otherwise coming back finds the mic
        // disabled and the progress UI still running.
        setVoiceState('idle');
        setIsProcessing(false);
        navigateToResults(parsedDrafts);
      } catch (error: any) {
        console.error('[HoloVoiceScreen] Voice flow error:', error);
        setErrorMessage(error.message || t('voice.states.error', 'Something went wrong'));
        setVoiceState('error');
        setIsProcessing(false);
      }
    } else if (voiceState === 'error' || voiceState === 'permission_denied') {
      // Retry
      setErrorMessage(null);
      setVoiceState('idle');
    }
  }, [voiceState, startRecording, stopRecording, parseTranscriptToItems, navigateToResults, t, isProcessing]);

  // At the limit the recording stops as if the user had tapped stop
  useEffect(() => {
    if (voiceState === 'listening' && elapsedSeconds >= MAX_RECORDING_SECONDS) {
      handleVoiceButtonPress();
    }
  }, [voiceState, elapsedSeconds, handleVoiceButtonPress]);

  const handleClose = useCallback(() => {
    if (recordingRef.current) {
      recordingRef.current.stopAndUnloadAsync().catch(() => {});
      recordingRef.current = null;
      setVoiceState('idle');
    }
    if (onClose) {
      onClose();
    } else {
      navigation.goBack();
    }
  }, [navigation, onClose]);

  // Get display text based on state
  const stateInfo = STATE_LABELS[voiceState];
  const displayText = t(stateInfo.labelKey, stateInfo.fallback);

  // Progress bar
  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: [0, PROGRESS_BAR_WIDTH - 8],
    extrapolate: 'clamp',
  });

  const shimmerTranslate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-100, PROGRESS_BAR_WIDTH + 100],
  });

  const isListening = voiceState === 'listening';

  // Main voice recording screen
  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        {/* Close button */}
        <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
          <Ionicons name="close" size={28} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.content}>
          {/* Holo Hologram */}
          <Animated.View style={[styles.hologramContainer, { transform: [{ scale: pulseAnim }] }]}>
            <HoloHologram
              size={160}
              intensity={0.95}
              animationState={isListening ? 'listening' : 'thinking'}
            />
          </Animated.View>

          {/* Main Text */}
          <Text style={[styles.mainText, { color: colors.text }]}>
            {displayText}
          </Text>

          {/* Error message */}
          {(voiceState === 'error' || voiceState === 'permission_denied') && errorMessage && (
            <Text style={[styles.errorText, { color: '#FF6B6B' }]}>
              {errorMessage}
            </Text>
          )}

          {/* Permission denied - Open Settings button */}
          {voiceState === 'permission_denied' && (
            <TouchableOpacity
              style={[styles.settingsButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={openSettings}
              activeOpacity={0.8}
            >
              <Ionicons name="settings-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.settingsButtonText}>
                {t('voice.openSettings', 'Open Settings')}
              </Text>
            </TouchableOpacity>
          )}

          {/* Progress Bar */}
          {(voiceState === 'listening' || voiceState === 'understanding') && (
            <View style={[styles.progressBarContainer, { 
              backgroundColor: isLight ? 'rgba(166, 245, 232, 0.25)' : 'rgba(166, 245, 232, 0.12)',
              borderColor: isLight ? 'rgba(166, 245, 232, 0.5)' : 'rgba(166, 245, 232, 0.3)',
            }]}>
              <Animated.View style={[styles.progressFill, { width: progressWidth }]}>
                <LinearGradient
                  colors={isLight 
                    ? ['#32C0B5', '#3DD9CE', '#5EEADF'] 
                    : ['#28A89F', '#32C0B5', '#3DD9CE']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.progressFillGradient}
                />
                <Animated.View style={[styles.shimmer, { transform: [{ translateX: shimmerTranslate }] }]}>
                  <LinearGradient
                    colors={['transparent', 'rgba(255,255,255,0.5)', 'transparent']}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.shimmerGradient}
                  />
                </Animated.View>
              </Animated.View>
            </View>
          )}
          {(voiceState === 'listening' || voiceState === 'understanding') && (
            <Text style={[styles.recordingClock, { color: colors.textSecondary }]}>
              {clockText(elapsedSeconds)} / {clockText(MAX_RECORDING_SECONDS)}
            </Text>
          )}

          {/* Voice button */}
          <TouchableOpacity
            style={[
              styles.voiceButton,
              {
                backgroundColor: isListening 
                  ? '#FF6B6B' 
                  : colors.deepTurquoise,
              },
            ]}
            onPress={handleVoiceButtonPress}
            activeOpacity={0.8}
            disabled={voiceState === 'understanding'}
          >
            <Ionicons
              name={
                isListening 
                  ? 'stop' 
                  : voiceState === 'error' || voiceState === 'permission_denied'
                    ? 'refresh'
                    : 'mic'
              }
              size={32}
              color="#FFFFFF"
            />
          </TouchableOpacity>

          {/* Voice button label */}
          <Text style={[styles.voiceButtonLabel, { color: colors.textSecondary }]}>
            {isListening 
              ? t('voice.tapToStop', 'Tap to stop')
              : voiceState === 'error' || voiceState === 'permission_denied'
                ? t('voice.tapToRetry', 'Tap to retry')
                : voiceState === 'understanding'
                  ? t('voice.processing', 'Processing...')
                  : t('voice.tapToSpeak', 'Tap to speak')}
          </Text>
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  closeButton: {
    position: 'absolute',
    top: spacing.xl + 44,
    right: spacing.lg,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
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
    paddingHorizontal: spacing.lg,
  },
  errorText: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  successCount: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  progressBarContainer: {
    width: PROGRESS_BAR_WIDTH,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 4,
    overflow: 'hidden',
    // The gap below moved to the clock under the bar, unchanged in size
    marginBottom: spacing.xs,
  },
  recordingClock: {
    ...textStyles.caption,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    marginBottom: spacing.lg,
  },
  progressFill: {
    height: '100%',
    borderRadius: 10,
    overflow: 'hidden',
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
  voiceButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
    marginTop: spacing.xl,
  },
  voiceButtonLabel: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: spacing.md,
  },
  settingsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: 24,
    marginBottom: spacing.lg,
  },
  settingsButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});

export default HoloVoiceScreen;

