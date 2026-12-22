/**
 * The cooking timer's chime (4 Dec 2026, Mariia): when a step's time runs out the
 * cook hears a soft two-note bell, not only feels the haptic. The sound is on by
 * default and the cook can mute it from the bell on the cooking screen; the
 * choice is kept on the device.
 *
 * Plays through `expo-audio` (already in the app), with a bundled .wav asset, so
 * it ships in an OTA update with no new native build. Respects the silent switch
 * on iOS: a muted phone stays quiet.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

const KEY = '@holo_fridge:cook_timer_sound';
const CHIME = require('@/assets/sounds/timer-chime.wav');

let cached: boolean | null = null;

/** Whether the chime plays. Defaults to on. */
export async function getTimerSound(): Promise<boolean> {
  if (cached != null) return cached;
  try {
    const v = await AsyncStorage.getItem(KEY);
    cached = v !== 'off';
  } catch {
    cached = true;
  }
  return cached;
}

export async function setTimerSound(on: boolean): Promise<void> {
  cached = on;
  try {
    await AsyncStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // The choice still holds for this session.
  }
}

let player: AudioPlayer | null = null;

/** Plays the chime once, if the cook has not muted it. Never throws. */
export async function playTimerChime(): Promise<void> {
  try {
    if (!(await getTimerSound())) return;
    if (!player) player = createAudioPlayer(CHIME);
    player.volume = 0.7;
    await player.seekTo(0);
    player.play();
  } catch {
    // Sound is a nicety; the haptic already told the cook.
  }
}

/** Frees the player when the cooking screen closes. */
export function releaseTimerChime(): void {
  try {
    player?.remove();
  } catch {
    // ignore
  }
  player = null;
}
