/**
 * useHoloVoiceRecording — records a voice note, transcribes it via the backend
 * STT endpoint and hands the text back to the caller.
 *
 * Extracted from the premium Holo chat screen's recording flow so the inline
 * recipe chat composer behaves exactly the same (mic button, timer, transcription
 * errors) without duplicating the logic.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Audio } from '@/services/voiceAudio';
import * as FileSystem from 'expo-file-system/legacy';
import { holoAlert } from '@/store/useHoloPromptStore';
import { apiClient } from '@/services/api';
import { toLimitAwareError, isLimitRefusedError } from '@/services/limitErrorToast';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useHoloStore } from '@/store/useHoloStore';

interface UseHoloVoiceRecordingArgs {
  /** Called with the transcribed text once recording stops successfully. */
  onTranscript: (text: string) => void | Promise<void>;
}

export function useHoloVoiceRecording({ onTranscript }: UseHoloVoiceRecordingArgs) {
  const { t } = useTranslation();
  const { startListening, stopListening } = useHoloStore();

  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Nothing is asked for or configured on mount: this composer only records, and
  // it does that from `startRecording`, which asks for the microphone and sets
  // the audio mode itself. Mounting a chat panel is not using the microphone.
  useEffect(() => {
    return () => {
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(console.error);
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
    };
  }, []);

  const startRecording = useCallback(async () => {
    try {
      if (!Audio || !Audio.Recording || !Audio.Recording.createAsync) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          t('alerts.voiceNotAvailablePlatform', 'Voice recording is not available on this platform. Please type your message instead.')
        );
        return;
      }

      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        holoAlert(
          t('holo.alerts.permissionTitle', 'Permission Required'),
          t('holo.alerts.microphonePermission', 'Microphone permission is required to record voice messages.')
        );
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
      setIsRecording(true);
      setRecordingDuration(0);
      startListening();

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (error: any) {
      console.error('Error starting recording:', error);
      holoAlert(
        t('holo.alerts.errorTitle', 'Error'),
        error.message || t('holo.alerts.recordingFailed', 'Failed to start recording. Please try again.')
      );
      setIsRecording(false);
      stopListening();
    }
  }, [t, startListening, stopListening]);

  const stopRecording = useCallback(async () => {
    let recordingUri: string | null = null;

    try {
      if (!recordingRef.current) return;

      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      await recordingRef.current.stopAndUnloadAsync();
      recordingUri = recordingRef.current.getURI();
      setIsRecording(false);
      stopListening();
      setRecordingDuration(0);
      recordingRef.current = null;

      if (!recordingUri) {
        throw new Error('No recording URI available');
      }

      const { session } = useAuthStore.getState();
      if (!session) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          t('holo.alerts.authRequired', 'Please log in to use voice recording.')
        );
        return;
      }

      setIsTranscribing(true);

      const isBackendHealthy = await apiClient.checkHealth();
      if (!isBackendHealthy) {
        throw new Error(
          'Backend server is not available. Please ensure the backend server is running.'
        );
      }

      const base64Audio = await FileSystem.readAsStringAsync(recordingUri, {
        encoding: 'base64',
      });

      const { language: appLanguage } = useLanguageStore.getState();

      const response = await apiClient.post<{ text: string }>(
        '/api/voice/stt',
        { audio: base64Audio, language: appLanguage },
        session.access_token,
        undefined,
        { userAction: true }
      );

      // A successful call that carries no transcript is silence, not a failure:
      // the service answers 200 with an empty string when a provider heard
      // nothing. Emptiness is therefore checked inside the success branch, so
      // that a request which actually failed still reports as a failure.
      if (response.success) {
        const transcribedText = response.data?.text?.trim() ?? '';
        if (transcribedText) {
          await onTranscript(transcribedText);
        } else {
          holoAlert(
            t('holo.alerts.errorTitle', 'Error'),
            t('holo.alerts.noSpeechDetected', 'No speech detected. Please try again.')
          );
        }
      } else {
        throw toLimitAwareError(
          response,
          t('holo.alerts.transcriptionFailed', 'Failed to transcribe audio. Please try again.')
        );
      }
    } catch (error: any) {
      console.error('Error stopping recording:', error);
      // A refusal is already on screen as a translated toast, and the server's
      // own message is English, so it must not be alerted on top.
      const timedOut = error?.message?.toLowerCase?.().includes('request timed out');
      if (!timedOut && !isLimitRefusedError(error)) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          error.message || t('holo.alerts.transcriptionFailed', 'Failed to transcribe audio. Please try again.')
        );
      }
    } finally {
      setIsTranscribing(false);
      if (recordingUri) {
        FileSystem.deleteAsync(recordingUri, { idempotent: true }).catch(console.error);
      }
      if (recordingRef.current) {
        const uri = recordingRef.current.getURI();
        if (uri) {
          FileSystem.deleteAsync(uri, { idempotent: true }).catch(console.error);
        }
        recordingRef.current = null;
      }
    }
  }, [t, stopListening, onTranscript]);

  const handleVoicePress = useCallback(async () => {
    if (isRecording) {
      await stopRecording();
    } else {
      await startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return { isRecording, recordingDuration, isTranscribing, handleVoicePress };
}

export default useHoloVoiceRecording;
