/**
 * Voice Chat Component
 * WebRTC-based voice chat with mobile optimizations
 * Features: PTT mode, VU meter, ICE reconnection, autoplay unlock
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  AppState,
  AppStateStatus,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Audio } from '@/services/voiceAudio';
import { Ionicons } from '@expo/vector-icons';
import { apiClient } from '@/services/api';
import { isMobile } from '@/utils/isMobile';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';

interface VoiceChatProps {
  onTranscript?: (text: string) => void;
  onRedirected?: () => void;
  onModerated?: () => void;
  pushToTalk?: boolean;
  autoplayHelper?: boolean;
}

interface ICEServerConfig {
  iceServers: RTCIceServer[];
}

interface RTCIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

type ConnectionState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'paused';

export const VoiceChat: React.FC<VoiceChatProps> = ({
  onTranscript,
  onRedirected,
  onModerated,
  pushToTalk: pushToTalkProp,
  autoplayHelper = true,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  
  // Determine PTT mode: default true on mobile, false on desktop
  const defaultPTT = isMobile();
  const [pushToTalk, setPushToTalk] = useState(pushToTalkProp ?? defaultPTT);
  
  // State
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showAutoplayPrompt, setShowAutoplayPrompt] = useState(false);
  const [iceConfig, setIceConfig] = useState<ICEServerConfig | null>(null);
  
  // Refs
  const recordingRef = useRef<Audio.Recording | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const reconnectAttemptedRef = useRef(false);
  const pttTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Fetch ICE configuration on mount
  useEffect(() => {
    fetchICEConfig();
  }, []);
  
  // Handle app state changes (background/foreground)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, [isRecording]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, []);
  
  const fetchICEConfig = async () => {
    try {
      const response = await apiClient.get<ICEServerConfig>('/api/config/webrtc');
      if (response.success && response.data) {
        setIceConfig(response.data);
        console.log('[VoiceChat] ICE config loaded:', response.data.iceServers.length, 'servers');
      }
    } catch (err: any) {
      console.error('[VoiceChat] Failed to fetch ICE config:', err);
      // Use default STUN servers as fallback
      setIceConfig({
        iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
      });
    }
  };
  
  const handleAppStateChange = (nextAppState: AppStateStatus) => {
    if (nextAppState === 'background' || nextAppState === 'inactive') {
      // Pause recording when app goes to background
      if (isRecording && recordingRef.current) {
        pauseRecording();
      }
    } else if (nextAppState === 'active') {
      // Resume if PTT is active or normal mode
      if (connectionState === 'paused' && !pushToTalk) {
        resumeRecording();
      }
    }
  };
  
  const pauseRecording = () => {
    if (recordingRef.current) {
      // Disable mic track
      setIsRecording(false);
      setConnectionState('paused');
      console.log('[VoiceChat] Recording paused');
    }
  };
  
  const resumeRecording = async () => {
    try {
      setIsRecording(true);
      setConnectionState('connected');
      console.log('[VoiceChat] Recording resumed');
    } catch (err) {
      console.error('[VoiceChat] Failed to resume recording:', err);
    }
  };
  
  const startVoiceChat = async () => {
    try {
      setError(null);
      setConnectionState('connecting');
      
      // Request microphone permissions
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        throw new Error('Microphone permission denied. Please enable it in settings.');
      }
      
      // Configure audio mode
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
      });
      
      // Start recording
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      
      // Setup audio analysis for VU meter
      if (Platform.OS === 'web') {
        await setupAudioAnalysis();
      }
      
      setIsRecording(!pushToTalk); // In PTT mode, start paused
      setConnectionState('connected');
      
      // Log metrics
      logMetric('voice_started');
      
    } catch (err: any) {
      console.error('[VoiceChat] Failed to start:', err);
      setError(err.message || t('holo.alerts.voiceStartFailed'));
      setConnectionState('failed');
      
      // Show user-friendly error
      if (err.message?.includes('permission')) {
        holoAlert(
          'Microphone Permission Required',
          'Please enable microphone access in your device settings to use voice chat.',
          [{ text: 'OK' }]
        );
      }
    }
  };
  
  const stopVoiceChat = async () => {
    try {
      await cleanup();
      setConnectionState('idle');
      setIsRecording(false);
      setAudioLevel(0);
    } catch (err) {
      console.error('[VoiceChat] Error stopping:', err);
    }
  };
  
  const cleanup = async () => {
    // Stop recording
    if (recordingRef.current) {
      try {
        await recordingRef.current.stopAndUnloadAsync();
      } catch (e) {
        console.error('[VoiceChat] Error stopping recording:', e);
      }
      recordingRef.current = null;
    }
    
    // Stop audio analysis
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    
    if (audioContextRef.current) {
      try {
        await audioContextRef.current.close();
      } catch (e) {
        console.error('[VoiceChat] Error closing audio context:', e);
      }
      audioContextRef.current = null;
    }
    
    // Clear PTT timeout
    if (pttTimeoutRef.current) {
      clearTimeout(pttTimeoutRef.current);
      pttTimeoutRef.current = null;
    }
  };
  
  const setupAudioAnalysis = async () => {
    try {
      // Only available on web platform
      if (Platform.OS !== 'web' || typeof window === 'undefined') {
        return;
      }
      
      // Get user media stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Create audio context and analyser
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      
      audioContextRef.current = audioContext;
      analyserRef.current = analyser;
      
      // Start VU meter animation
      updateAudioLevel();
    } catch (err) {
      console.error('[VoiceChat] Failed to setup audio analysis:', err);
    }
  };
  
  const updateAudioLevel = () => {
    if (!analyserRef.current) return;
    
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(dataArray);
    
    // Calculate average volume
    const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
    const normalizedLevel = Math.min(average / 128, 1); // Normalize to 0-1
    
    setAudioLevel(normalizedLevel);
    
    // Continue animation
    animationFrameRef.current = requestAnimationFrame(updateAudioLevel);
  };
  
  const togglePTT = () => {
    if (!isRecording && connectionState === 'connected') {
      // Enable mic
      setIsRecording(true);
      
      // Auto-disable after 30 seconds (tap-to-talk timeout)
      if (pttTimeoutRef.current) {
        clearTimeout(pttTimeoutRef.current);
      }
      pttTimeoutRef.current = setTimeout(() => {
        setIsRecording(false);
      }, 30000);
      
    } else if (isRecording) {
      // Disable mic
      setIsRecording(false);
      if (pttTimeoutRef.current) {
        clearTimeout(pttTimeoutRef.current);
        pttTimeoutRef.current = null;
      }
    }
  };
  
  const handleReconnect = async () => {
    if (reconnectAttemptedRef.current) {
      holoAlert(
        'Connection Failed',
        'Unable to reconnect. Please try again later.',
        [{ text: 'OK' }]
      );
      return;
    }
    
    reconnectAttemptedRef.current = true;
    logMetric('voice_reconnect');
    
    try {
      await cleanup();
      await startVoiceChat();
      reconnectAttemptedRef.current = false;
    } catch (err) {
      console.error('[VoiceChat] Reconnection failed:', err);
      setConnectionState('failed');
    }
  };
  
  const logMetric = async (event: string) => {
    try {
      await apiClient.post('/api/metrics/client', { event, count: 1 });
    } catch (err) {
      // Silently fail - metrics are not critical
      console.log('[VoiceChat] Metrics logging disabled or failed');
    }
  };
  
  const unlockAudio = async () => {
    // Attempt to play silent audio to unlock autoplay
    if (Platform.OS === 'web' && audioElementRef.current) {
      try {
        await audioElementRef.current.play();
        setShowAutoplayPrompt(false);
      } catch (err) {
        console.error('[VoiceChat] Autoplay unlock failed:', err);
      }
    }
  };
  
  // Render connection state indicator
  const renderConnectionState = () => {
    const stateConfig = {
      idle: { icon: 'radio-outline' as const, color: colors.textSecondary, text: t('voice.startVoice') },
      connecting: { icon: 'sync-outline' as const, color: colors.deepTurquoise, text: 'Connecting...' },
      connected: { icon: 'radio' as const, color: colors.mintTeal, text: 'Connected' },
      disconnected: { icon: 'alert-circle-outline' as const, color: colors.textSecondary, text: 'Disconnected' },
      failed: { icon: 'close-circle-outline' as const, color: '#FF6B6B', text: 'Failed' },
      paused: { icon: 'pause-circle-outline' as const, color: colors.textSecondary, text: 'Paused' },
    };
    
    const config = stateConfig[connectionState];
    
    return (
      <View style={styles.stateContainer}>
        <Ionicons name={config.icon} size={20} color={config.color} />
        <Text style={[styles.stateText, { color: config.color }]}>{config.text}</Text>
      </View>
    );
  };
  
  // Render VU meter
  const renderVUMeter = () => {
    if (!isRecording || connectionState !== 'connected') return null;
    
    return (
      <View style={styles.vuMeterContainer}>
        <View style={styles.vuMeterTrack}>
          <View
            style={[
              styles.vuMeterBar,
              {
                width: `${audioLevel * 100}%`,
                backgroundColor: colors.mintTeal,
              },
            ]}
          />
        </View>
      </View>
    );
  };
  
  return (
    <View style={styles.container}>
      {/* Autoplay unlock prompt */}
      {showAutoplayPrompt && autoplayHelper && (
        <View style={[styles.promptBanner, { backgroundColor: colors.deepTurquoise }]}>
          <Text style={styles.promptText}>{t('voice.tapToEnableAudio')}</Text>
          <TouchableOpacity onPress={unlockAudio} style={styles.promptButton}>
            <Text style={styles.promptButtonText}>{t('voice.enable')}</Text>
          </TouchableOpacity>
        </View>
      )}
      
      {/* Error banner */}
      {error && (
        <View style={[styles.errorBanner, { backgroundColor: '#FF6B6B' }]}>
          <Ionicons name="alert-circle" size={16} color="#FFFFFF" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
      
      {/* Connection state */}
      {renderConnectionState()}
      
      {/* VU Meter */}
      {renderVUMeter()}
      
      {/* Controls */}
      <View style={styles.controls}>
        {connectionState === 'idle' ? (
          <TouchableOpacity
            style={[styles.mainButton, { backgroundColor: colors.deepTurquoise }]}
            onPress={startVoiceChat}
          >
            <Ionicons name="mic" size={24} color="#FFFFFF" />
            <Text style={styles.mainButtonText}>{t('voice.startVoice')}</Text>
          </TouchableOpacity>
        ) : connectionState === 'failed' || connectionState === 'disconnected' ? (
          <TouchableOpacity
            style={[styles.mainButton, { backgroundColor: colors.deepTurquoise }]}
            onPress={handleReconnect}
          >
            <Ionicons name="refresh" size={24} color="#FFFFFF" />
            <Text style={styles.mainButtonText}>{t('voice.reconnect')}</Text>
          </TouchableOpacity>
        ) : (
          <>
            {pushToTalk && (
              <TouchableOpacity
                style={[
                  styles.pttButton,
                  {
                    backgroundColor: isRecording ? colors.mintTeal : colors.deepTurquoise,
                  },
                ]}
                onPress={togglePTT}
              >
                <Ionicons
                  name={isRecording ? 'mic' : 'mic-off'}
                  size={32}
                  color="#FFFFFF"
                />
                <Text style={styles.pttButtonText}>
                  {isRecording ? 'Release to Stop' : 'Tap to Talk'}
                </Text>
              </TouchableOpacity>
            )}
            
            <TouchableOpacity
              style={[styles.secondaryButton, { backgroundColor: '#FF6B6B' }]}
              onPress={stopVoiceChat}
            >
              <Ionicons name="stop" size={20} color="#FFFFFF" />
              <Text style={styles.secondaryButtonText}>{t('voice.stop')}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.secondaryButton, { backgroundColor: colors.textSecondary }]}
              onPress={() => setPushToTalk(!pushToTalk)}
            >
              <Ionicons
                name={pushToTalk ? 'hand-left' : 'mic'}
                size={20}
                color="#FFFFFF"
              />
              <Text style={styles.secondaryButtonText}>
                {pushToTalk ? 'PTT' : 'Always On'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
      
      {/* Hidden audio element for web autoplay unlock */}
      {Platform.OS === 'web' && (
        <audio
          ref={(el) => {
            audioElementRef.current = el;
          }}
          playsInline
          style={{ display: 'none' }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
  },
  promptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: 8,
    marginBottom: spacing.md,
  },
  promptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  promptButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 6,
  },
  promptButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 8,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 14,
    flex: 1,
  },
  stateContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  stateText: {
    fontSize: 16,
    fontWeight: '600',
  },
  vuMeterContainer: {
    marginBottom: spacing.lg,
  },
  vuMeterTrack: {
    height: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  vuMeterBar: {
    height: '100%',
    borderRadius: 4,
  },
  controls: {
    gap: spacing.md,
  },
  mainButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    borderRadius: 12,
    gap: spacing.sm,
  },
  mainButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  pttButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    borderRadius: 80,
    width: 160,
    height: 160,
    alignSelf: 'center',
  },
  pttButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    borderRadius: 8,
    gap: spacing.sm,
  },
  secondaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
