/**
 * Holo Voice Mapping
 * Maps Holo personality tones to OpenAI TTS voices
 */

export type HoloPersonality = 'happy' | 'caring' | 'funny' | 'serious' | 'inspired';
export type TTSVoice = 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';

/**
 * Available TTS voices with descriptions
 */
export const TTS_VOICES: Array<{ value: TTSVoice; label: string; description: string }> = [
  { value: 'alloy', label: 'Alloy', description: 'Warm, balanced neutral voice' },
  { value: 'echo', label: 'Echo', description: 'Clear, inspiring voice' },
  { value: 'fable', label: 'Fable', description: 'Expressive, storytelling voice' },
  { value: 'onyx', label: 'Onyx', description: 'Deep, authoritative male voice' },
  { value: 'nova', label: 'Nova', description: 'Bright, energetic female voice' },
  { value: 'shimmer', label: 'Shimmer', description: 'Playful, expressive voice' },
];

/**
 * Maps Holo personality tone to OpenAI TTS voice
 * Voice characteristics:
 * - happy: nova (bright, energetic female voice)
 * - caring: alloy (warm, balanced neutral voice)
 * - funny: shimmer (playful, expressive voice)
 * - serious: onyx (deep, authoritative male voice)
 * - inspired: echo (clear, inspiring voice)
 */
export const getVoiceForTone = (tone: HoloPersonality): TTSVoice => {
  const voiceMap: Record<HoloPersonality, TTSVoice> = {
    happy: 'nova',
    caring: 'alloy',
    funny: 'shimmer',
    serious: 'onyx',
    inspired: 'echo',
  };
  
  return voiceMap[tone] || 'alloy';
};

/**
 * Gets the voice to use for Holo
 * If a custom voice is set, use it; otherwise fall back to personality-based voice
 */
export const getHoloVoice = (
  customVoice: TTSVoice | undefined | null,
  personality: HoloPersonality
): TTSVoice => {
  if (customVoice && TTS_VOICES.some(v => v.value === customVoice)) {
    return customVoice;
  }
  return getVoiceForTone(personality);
};

