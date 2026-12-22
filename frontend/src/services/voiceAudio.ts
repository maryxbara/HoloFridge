/**
 * Voice recording and TTS playback on `expo-audio`.
 *
 * SDK 57 dropped `expo-av` (last release Dec 2025, absent from Expo Go 57 and
 * from the SDK's native module set), so the five places that recorded a voice
 * note or played Holo's spoken reply moved here. The surface deliberately keeps
 * the call shape those sites were written against — `Recording.createAsync`,
 * `stopAndUnloadAsync`, `getURI`, `Sound.createAsync`,
 * `setOnPlaybackStatusUpdate` — so the migration is an import swap and the
 * recording flows (permission ask on press, timer, STT upload, temp-file
 * cleanup) did not have to be rewritten during the SDK bump.
 *
 * Only what the app uses is here. New audio work should call `expo-audio`
 * directly rather than growing this file.
 */

import { Platform } from 'react-native';
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync as setExpoAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
  type PermissionResponse,
  type RecordingOptions,
} from 'expo-audio';
import type { EventSubscription } from 'expo';

type NativeRecorder = InstanceType<typeof AudioModule.AudioRecorder>;

/**
 * The native recorder reads flat options: `outputFormat`, `audioQuality` and
 * the rest sit at the top level, not under `ios` / `android` as in the presets.
 * `useAudioRecorder` flattens them (expo-audio's internal
 * `createRecordingOptions`, not exported); constructing the recorder directly
 * must do the same, or iOS falls back to uncompressed PCM inside an .m4a file
 * that the transcriber rejects as undecodable.
 */
export function platformRecordingOptions(options: RecordingOptions): Record<string, unknown> {
  const common = {
    extension: options.extension,
    sampleRate: options.sampleRate,
    numberOfChannels: options.numberOfChannels,
    bitRate: options.bitRate,
    isMeteringEnabled: options.isMeteringEnabled ?? false,
  };
  if (Platform.OS === 'ios') return { ...common, directory: options.directory, ...options.ios };
  if (Platform.OS === 'android') return { ...common, directory: options.directory, ...options.android };
  return { ...common, ...options.web };
}

/** The flags the app sets; mapped onto expo-audio's platform-neutral names. */
export interface VoiceAudioMode {
  allowsRecordingIOS?: boolean;
  playsInSilentModeIOS?: boolean;
  staysActiveInBackground?: boolean;
}

export interface VoicePlaybackStatus {
  isLoaded: boolean;
  didJustFinish: boolean;
}

/** One voice note: created already recording, stopped once, then read. */
export class VoiceRecording {
  private uri: string | null = null;
  private unloaded = false;

  private constructor(private readonly recorder: NativeRecorder) {}

  static async createAsync(options: RecordingOptions = RecordingPresets.HIGH_QUALITY): Promise<{ recording: VoiceRecording }> {
    const recorder = new AudioModule.AudioRecorder(platformRecordingOptions(options) as any);
    await recorder.prepareToRecordAsync();
    recorder.record();
    return { recording: new VoiceRecording(recorder) };
  }

  /** `durationMillis` is the length so far; 0 once unloaded. */
  async getStatusAsync(): Promise<{ isRecording: boolean; durationMillis: number }> {
    if (this.unloaded) return { isRecording: false, durationMillis: 0 };
    return { isRecording: this.recorder.isRecording, durationMillis: Math.round(this.recorder.currentTime * 1000) };
  }

  /** Stops if still running and frees the native recorder; the file URI survives. */
  async stopAndUnloadAsync(): Promise<void> {
    if (this.unloaded) return;
    this.unloaded = true;
    try {
      if (this.recorder.isRecording) await this.recorder.stop();
    } finally {
      this.uri = this.recorder.uri;
      this.recorder.release();
    }
  }

  getURI(): string | null {
    return this.unloaded ? this.uri : this.recorder.uri;
  }
}

/** Playback of one TTS clip; `createAsync` with `shouldPlay` starts it at once. */
export class VoiceSound {
  private subscription: EventSubscription | null = null;
  private removed = false;

  private constructor(private readonly player: AudioPlayer) {}

  static async createAsync(source: { uri: string }, initialStatus: { shouldPlay?: boolean } = {}): Promise<{ sound: VoiceSound }> {
    const player = createAudioPlayer({ uri: source.uri }, { updateInterval: 250 });
    const sound = new VoiceSound(player);
    if (initialStatus.shouldPlay) player.play();
    return { sound };
  }

  setOnPlaybackStatusUpdate(onUpdate: ((status: VoicePlaybackStatus) => void) | null): void {
    this.subscription?.remove();
    this.subscription = null;
    if (!onUpdate || this.removed) return;
    this.subscription = this.player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
      onUpdate({ isLoaded: status.isLoaded, didJustFinish: status.didJustFinish });
    });
  }

  async stopAsync(): Promise<void> {
    if (!this.removed) this.player.pause();
  }

  async unloadAsync(): Promise<void> {
    if (this.removed) return;
    this.removed = true;
    this.subscription?.remove();
    this.subscription = null;
    this.player.remove();
  }
}

export const Audio = {
  Recording: VoiceRecording,
  Sound: VoiceSound,
  RecordingOptionsPresets: RecordingPresets,
  requestPermissionsAsync: (): Promise<PermissionResponse> => requestRecordingPermissionsAsync(),
  setAudioModeAsync: (mode: VoiceAudioMode): Promise<void> =>
    setExpoAudioModeAsync({
      ...(mode.allowsRecordingIOS !== undefined ? { allowsRecording: mode.allowsRecordingIOS } : {}),
      ...(mode.playsInSilentModeIOS !== undefined ? { playsInSilentMode: mode.playsInSilentModeIOS } : {}),
      ...(mode.staysActiveInBackground !== undefined ? { shouldPlayInBackground: mode.staysActiveInBackground } : {}),
    }),
};

// Namespace-style types so `Audio.Recording` / `Audio.Sound` keep working as
// type annotations at the call sites.
// eslint-disable-next-line @typescript-eslint/no-namespace
export declare namespace Audio {
  type Recording = VoiceRecording;
  type Sound = VoiceSound;
}
