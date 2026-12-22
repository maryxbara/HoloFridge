/**
 * useVoiceInput Hook
 * Reusable speech-to-text hook for voice input fields
 * Uses platform STT via backend /api/voice/stt endpoint
 * Language automatically matches app language setting
 */

import { useState, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Audio } from '@/services/voiceAudio';
import * as FileSystem from 'expo-file-system/legacy';
import { apiClient } from '@/services/api';
import { toLimitAwareError, isLimitRefusedError } from '@/services/limitErrorToast';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useTranslation } from 'react-i18next';

export type VoiceInputState = 'idle' | 'recording' | 'processing';

interface UseVoiceInputOptions {
  onTranscript?: (text: string) => void;
  onError?: (error: string) => void;
  maxDurationMs?: number;
}

interface UseVoiceInputReturn {
  state: VoiceInputState;
  isRecording: boolean;
  isProcessing: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<string | null>;
  cancelRecording: () => Promise<void>;
}

export function useVoiceInput(options: UseVoiceInputOptions = {}): UseVoiceInputReturn {
  const { onTranscript, onError, maxDurationMs = 30000 } = options;
  const { t } = useTranslation();
  const { session } = useAuthStore();
  const { language } = useLanguageStore();
  
  const [state, setState] = useState<VoiceInputState>('idle');
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  const isRecording = state === 'recording';
  const isProcessing = state === 'processing';

  const cleanup = useCallback(async () => {
    if (recordingTimerRef.current) {
      clearTimeout(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    
    if (recordingRef.current) {
      try {
        const status = await recordingRef.current.getStatusAsync();
        if (status.isRecording) {
          await recordingRef.current.stopAndUnloadAsync();
        }
      } catch (e) {
        // Recording may already be stopped
      }
      recordingRef.current = null;
    }
  }, []);

  const startRecording = useCallback(async () => {
    try {
      // Check platform support
      if (Platform.OS === 'web') {
        const errorMsg = t('inventory.voice.notSupportedWeb', 'Voice input is not supported on web.');
        holoAlert(t('common.info', 'Info'), errorMsg);
        onError?.(errorMsg);
        return;
      }
      
      // Check if Audio is available
      if (!Audio || !Audio.Recording || !Audio.Recording.createAsync) {
        const errorMsg = t('inventory.voice.notAvailable', 'Voice recording is not available on this platform.');
        holoAlert(t('common.info', 'Info'), errorMsg);
        onError?.(errorMsg);
        return;
      }

      // Request permissions
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        const errorMsg = t('inventory.voice.permissionRequired', 'Microphone permission is required for voice input.');
        holoAlert(
          t('holo.alerts.permissionTitle', 'Permission Required'),
          errorMsg
        );
        onError?.(errorMsg);
        return;
      }

      // Set audio mode
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // Start recording
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      recordingRef.current = recording;
      setState('recording');

      // Auto-stop after max duration
      recordingTimerRef.current = setTimeout(async () => {
        if (recordingRef.current) {
          await stopRecording();
        }
      }, maxDurationMs);
      
    } catch (error: any) {
      console.error('[useVoiceInput] Failed to start recording:', error);
      const errorMsg = t('inventory.voice.startFailed', 'Failed to start recording. Please try again.');
      holoAlert(t('holo.alerts.errorTitle', 'Error'), errorMsg);
      onError?.(errorMsg);
      setState('idle');
    }
  }, [t, onError, maxDurationMs]);

  const stopRecording = useCallback(async (): Promise<string | null> => {
    if (!recordingRef.current) {
      setState('idle');
      return null;
    }

    try {
      setState('processing');
      
      // Clear auto-stop timer
      if (recordingTimerRef.current) {
        clearTimeout(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      // Stop recording
      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      if (!uri) {
        throw new Error('No recording URI available');
      }

      // Validate URI is a valid file path
      if (!uri.startsWith('file://') && !uri.startsWith('/')) {
        throw new Error(`Invalid recording URI format: ${uri}`);
      }

      // Convert to base64 for API - use string 'base64' for compatibility
      let base64Audio: string;
      try {
        base64Audio = await FileSystem.readAsStringAsync(uri, {
          encoding: 'base64',
        });
      } catch (fileError: any) {
        console.error('[useVoiceInput] Failed to read audio file:', fileError);
        throw new Error(`Failed to read audio file: ${fileError.message || 'Unknown error'}`);
      }

      if (!base64Audio || base64Audio.length === 0) {
        throw new Error('Audio file is empty');
      }

      // Send to STT endpoint with language hint
      const response = await apiClient.post<{ text: string }>(
        '/api/voice/stt',
        { 
          audio: base64Audio,
          language: language, // Pass app language for STT
        },
        session?.access_token,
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
          onTranscript?.(transcribedText);
          setState('idle');
          return transcribedText;
        } else {
          const errorMsg = t('holo.alerts.noSpeechDetected', 'No speech detected. Please try again.');
          holoAlert(t('holo.alerts.errorTitle', 'Error'), errorMsg);
          onError?.(errorMsg);
        }
      } else {
        throw toLimitAwareError(
          response,
          t('inventory.voice.transcriptionFailed', 'Failed to transcribe audio. Please try again.')
        );
      }
    } catch (error: any) {
      console.error('[useVoiceInput] Failed to process recording:', error);
      // A refusal is already on screen as a translated toast, and it was not a
      // transcription failure — saying so would send the user to retry a
      // recording that was never the problem.
      if (isLimitRefusedError(error)) {
        onError?.(error.message);
      } else {
        const errorMsg = t('inventory.voice.transcriptionFailed', 'Failed to transcribe audio. Please try again.');
        holoAlert(t('holo.alerts.errorTitle', 'Error'), errorMsg);
        onError?.(errorMsg);
      }
    }
    
    setState('idle');
    return null;
  }, [session, language, t, onTranscript, onError]);

  const cancelRecording = useCallback(async () => {
    await cleanup();
    setState('idle');
  }, [cleanup]);

  return {
    state,
    isRecording,
    isProcessing,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}

/**
 * Smart dictation parser for Add Item voice input
 * Parses spoken text into structured product data
 * 
 * Example inputs:
 * - "Milk 1 liter Fridge Dairy expires tomorrow price 2.99"
 * - "Tomatoes 500 grams vegetables"
 * - "Bread"
 */
export interface ParsedProductData {
  name: string;
  quantity?: number;
  unit?: string;
  location?: string;
  category?: string;
  expiresOn?: Date;
  price?: number;
  confidence: 'high' | 'low';
}

// Location keywords mapping (multilingual basics)
const LOCATION_KEYWORDS: Record<string, string[]> = {
  fridge: ['fridge', 'refrigerator', 'холодильник', 'kühlschrank', 'réfrigérateur', 'nevera', 'frigo', 'lodówka', 'frigider', 'šaldytuvas', 'холодильник'],
  freezer: ['freezer', 'морозильник', 'gefrierschrank', 'congélateur', 'congelador', 'congelatore', 'zamrażarka', 'congelator', 'šaldiklis', 'морозилка'],
  pantry: ['pantry', 'кладовая', 'speisekammer', 'garde-manger', 'despensa', 'dispensa', 'spiżarnia', 'cămară', 'sandėliukas', 'комора'],
  longTerm: ['long term', 'long-term', 'storage', 'долгосрочный', 'langzeit', 'longue durée', 'largo plazo', 'lungo termine', 'długoterminowy', 'termen lung', 'ilgalaikis', 'довгостроковий'],
};

// Category keywords mapping
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  vegetables_fruits: ['vegetable', 'vegetables', 'fruit', 'fruits', 'produce', 'овощи', 'фрукты', 'gemüse', 'obst', 'légumes', 'fruits', 'verduras', 'frutas', 'verdure', 'frutta', 'warzywa', 'owoce', 'legume', 'fructe', 'daržovės', 'vaisiai', 'овочі', 'фрукти'],
  dairy_eggs: ['dairy', 'milk', 'cheese', 'yogurt', 'eggs', 'egg', 'молочные', 'яйца', 'milchprodukte', 'eier', 'produits laitiers', 'œufs', 'lácteos', 'huevos', 'latticini', 'uova', 'nabiał', 'jaja', 'lactate', 'ouă', 'pieno produktai', 'kiaušiniai', 'молочні', 'яйця'],
  meat_fish_protein: ['meat', 'fish', 'chicken', 'beef', 'pork', 'protein', 'мясо', 'рыба', 'fleisch', 'fisch', 'viande', 'poisson', 'carne', 'pescado', 'pesce', 'mięso', 'ryba', 'carne', 'pește', 'mėsa', 'žuvis', "м'ясо", 'риба'],
  grains_bakery: ['bread', 'bakery', 'grains', 'pasta', 'rice', 'хлеб', 'выпечка', 'brot', 'bäckerei', 'pain', 'boulangerie', 'pan', 'panadería', 'pane', 'panetteria', 'chleb', 'pieczywo', 'pâine', 'brutărie', 'duona', 'kepiniai', 'хліб', 'випічка'],
  sweets_snacks: ['sweets', 'snacks', 'candy', 'chocolate', 'сладости', 'süßigkeiten', 'snacks', 'bonbons', 'dulces', 'dolci', 'słodycze', 'dulciuri', 'saldumynai', 'солодощі'],
};

// Unit keywords mapping
const UNIT_KEYWORDS: Record<string, string[]> = {
  pcs: ['pcs', 'pieces', 'piece', 'штуки', 'штука', 'stück', 'pièces', 'piezas', 'pezzi', 'sztuki', 'bucăți', 'vienetai', 'штук'],
  kg: ['kg', 'kilogram', 'kilograms', 'kilo', 'кг', 'килограмм'],
  g: ['g', 'gram', 'grams', 'г', 'грамм'],
  ml: ['ml', 'milliliter', 'milliliters', 'мл', 'миллилитр'],
  L: ['l', 'liter', 'liters', 'litre', 'litres', 'л', 'литр'],
};

// Expiration keywords
const EXPIRATION_KEYWORDS = {
  today: ['today', 'сегодня', 'heute', "aujourd'hui", 'hoy', 'oggi', 'dzisiaj', 'astăzi', 'šiandien', 'сьогодні'],
  tomorrow: ['tomorrow', 'завтра', 'morgen', 'demain', 'mañana', 'domani', 'jutro', 'mâine', 'rytoj', 'завтра'],
  inDays: /in\s+(\d+)\s+days?|через\s+(\d+)\s+дн|in\s+(\d+)\s+tagen?|dans\s+(\d+)\s+jours?|en\s+(\d+)\s+días?|tra\s+(\d+)\s+giorni?|za\s+(\d+)\s+dni|în\s+(\d+)\s+zile?|po\s+(\d+)\s+dienų?|через\s+(\d+)\s+дн/i,
};

export function parseSmartDictation(text: string): ParsedProductData {
  const lowerText = text.toLowerCase();
  const words = lowerText.split(/\s+/);
  
  let result: ParsedProductData = {
    name: text.trim(),
    confidence: 'low',
  };

  // Parse location
  for (const [location, keywords] of Object.entries(LOCATION_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lowerText.includes(keyword)) {
        result.location = location;
        break;
      }
    }
    if (result.location) break;
  }

  // Parse category
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lowerText.includes(keyword)) {
        result.category = category;
        break;
      }
    }
    if (result.category) break;
  }

  // Parse quantity and unit
  const quantityMatch = lowerText.match(/(\d+(?:[.,]\d+)?)\s*(pcs?|pieces?|kg|g|ml|l|liter|liters?|кг|г|мл|л|штук[иа]?|stück|pièces?|piezas?|pezzi|sztuk[иa]?|bucăți|vienetai)?/i);
  if (quantityMatch) {
    result.quantity = parseFloat(quantityMatch[1].replace(',', '.'));
    
    if (quantityMatch[2]) {
      const unitText = quantityMatch[2].toLowerCase();
      for (const [unit, keywords] of Object.entries(UNIT_KEYWORDS)) {
        if (keywords.some(k => unitText.includes(k) || k.includes(unitText))) {
          result.unit = unit;
          break;
        }
      }
    }
  }

  // Parse expiration
  // Check for "today"
  if (EXPIRATION_KEYWORDS.today.some(k => lowerText.includes(k))) {
    result.expiresOn = new Date();
  }
  // Check for "tomorrow"
  else if (EXPIRATION_KEYWORDS.tomorrow.some(k => lowerText.includes(k))) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    result.expiresOn = tomorrow;
  }
  // Check for "in X days"
  else {
    const daysMatch = lowerText.match(EXPIRATION_KEYWORDS.inDays);
    if (daysMatch) {
      const days = parseInt(daysMatch.slice(1).find(d => d) || '0');
      if (days > 0) {
        const futureDate = new Date();
        futureDate.setDate(futureDate.getDate() + days);
        result.expiresOn = futureDate;
      }
    }
  }

  // Parse price
  const priceMatch = lowerText.match(/(?:price|цена|preis|prix|precio|prezzo|cena|preț|kaina|ціна)\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:€|\$|£|usd|eur|грн|руб)/i);
  if (priceMatch) {
    const priceStr = priceMatch[1] || priceMatch[2];
    result.price = parseFloat(priceStr.replace(',', '.'));
  }

  // Clean up the name by removing parsed keywords
  let cleanName = text;
  
  // Remove quantity+unit pattern
  if (quantityMatch) {
    cleanName = cleanName.replace(quantityMatch[0], '');
  }
  
  // Remove location keywords
  if (result.location) {
    for (const keyword of LOCATION_KEYWORDS[result.location]) {
      cleanName = cleanName.replace(new RegExp(`\\b${keyword}\\b`, 'gi'), '');
    }
  }
  
  // Remove category keywords
  if (result.category) {
    for (const keyword of CATEGORY_KEYWORDS[result.category]) {
      cleanName = cleanName.replace(new RegExp(`\\b${keyword}\\b`, 'gi'), '');
    }
  }
  
  // Remove expiration keywords
  [...EXPIRATION_KEYWORDS.today, ...EXPIRATION_KEYWORDS.tomorrow, 'expires', 'expiring', 'истекает', 'срок'].forEach(k => {
    cleanName = cleanName.replace(new RegExp(`\\b${k}\\b`, 'gi'), '');
  });
  cleanName = cleanName.replace(EXPIRATION_KEYWORDS.inDays, '');
  
  // Remove price pattern
  if (priceMatch) {
    cleanName = cleanName.replace(priceMatch[0], '');
  }
  
  // Clean up extra spaces and punctuation
  cleanName = cleanName.replace(/[,.:;]+/g, ' ').replace(/\s+/g, ' ').trim();
  
  // Capitalize first letter
  if (cleanName.length > 0) {
    cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
  }
  
  result.name = cleanName || text.trim();
  
  // Set confidence based on how much we parsed
  const parsedFields = [result.quantity, result.location, result.category, result.expiresOn, result.price].filter(Boolean).length;
  result.confidence = parsedFields >= 2 ? 'high' : 'low';

  return result;
}

