/**
 * The voice recorder must hand the native recorder flat options. Given the
 * preset as is (format under `ios` / `android`), iOS recorded uncompressed PCM
 * in an .m4a file and every transcription failed as "could not be decoded".
 */

import { Platform } from 'react-native';

const mockRecorderArgs: unknown[] = [];

jest.mock('expo-audio', () => ({
  AudioModule: {
    AudioRecorder: jest.fn().mockImplementation((options: unknown) => {
      mockRecorderArgs.push(options);
      return { prepareToRecordAsync: jest.fn(async () => undefined), record: jest.fn(), isRecording: true, currentTime: 0, uri: 'file:///r.m4a' };
    }),
  },
  RecordingPresets: {
    HIGH_QUALITY: {
      extension: '.m4a',
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
      android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
      ios: { outputFormat: 'aac ', audioQuality: 127, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
      web: { mimeType: 'audio/webm', bitsPerSecond: 128000 },
    },
  },
  createAudioPlayer: jest.fn(),
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(),
}));

import { Audio, platformRecordingOptions } from '../voiceAudio';

describe('voiceAudio recorder options', () => {
  it('lifts the platform block to the top level, so the file is AAC', async () => {
    await Audio.Recording.createAsync();
    const passed = mockRecorderArgs[0] as Record<string, unknown>;
    expect(passed).not.toHaveProperty('ios');
    expect(passed).not.toHaveProperty('android');
    expect(passed).toMatchObject({ extension: '.m4a', sampleRate: 44100, bitRate: 128000 });
    if (Platform.OS === 'ios') expect(passed).toMatchObject({ outputFormat: 'aac ', audioQuality: 127 });
    if (Platform.OS === 'android') expect(passed).toMatchObject({ outputFormat: 'mpeg4', audioEncoder: 'aac' });
  });

  it('keeps metering off unless asked', () => {
    const flat = platformRecordingOptions(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    expect(flat.isMeteringEnabled).toBe(false);
  });
});
