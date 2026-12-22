/**
 * When the microphone is asked for.
 *
 * Mounting a chat panel used to ask, which put the system prompt in front of
 * someone who had opened a recipe to read it. App Review 5.1.1 is explicit that
 * the request belongs to the moment the feature is used, so the only thing that
 * may trigger it is the mic button.
 *
 * The mount effect also used to set `allowsRecordingIOS`, which is its own way of
 * asking: it puts the iOS session into play-and-record, and iOS prompts when that
 * session activates. Removing the request but leaving the audio mode behind would
 * have looked fixed and behaved identically, so both are covered here.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/services/voiceAudio', () => ({
  Audio: {
    requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    setAudioModeAsync: jest.fn(async () => {}),
    Recording: {
      // stopAndUnloadAsync has to return a promise: the hook's unmount cleanup
      // calls .catch on it, and a throw there would strand the duration timer.
      createAsync: jest.fn(async () => ({
        recording: { stopAndUnloadAsync: jest.fn(async () => {}) },
      })),
    },
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));

jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/services/api', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/services/limitErrorToast', () => ({
  toLimitAwareError: (error: unknown) => error,
  isLimitRefusedError: () => false,
}));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 't' } }) },
}));
jest.mock('@/store/useLanguageStore', () => ({
  useLanguageStore: { getState: () => ({ language: 'en' }) },
}));
jest.mock('@/store/useHoloStore', () => ({
  useHoloStore: Object.assign(
    () => ({ startListening: jest.fn(), stopListening: jest.fn() }),
    { getState: () => ({ personality: 'warm' }) },
  ),
}));

import { Audio } from '@/services/voiceAudio';

import { useHoloVoiceRecording } from '../useHoloVoiceRecording';

const audio = Audio as unknown as {
  requestPermissionsAsync: jest.Mock;
  setAudioModeAsync: jest.Mock;
  Recording: { createAsync: jest.Mock };
};

/** Every tree mounted in a test, torn down afterwards. */
let mounted: TestRenderer.ReactTestRenderer[] = [];

/** Mounts the hook the way a chat composer does, and exposes the mic press. */
async function mountComposer() {
  let press!: () => Promise<void>;

  const Probe: React.FC = () => {
    const { handleVoicePress } = useHoloVoiceRecording({ onTranscript: jest.fn() });
    press = handleVoicePress as () => Promise<void>;
    return null;
  };

  await act(async () => {
    mounted.push(TestRenderer.create(<Probe />));
  });

  return {
    pressMic: async () => {
      await act(async () => {
        await press();
      });
    },
  };
}

// Recording leaves a duration timer running, and the hook clears it on unmount.
// Without this the run does not end.
afterEach(async () => {
  await act(async () => {
    mounted.forEach((tree) => tree.unmount());
  });
  mounted = [];
});

beforeEach(() => {
  audio.requestPermissionsAsync.mockReset().mockResolvedValue({ status: 'granted' });
  audio.setAudioModeAsync.mockReset().mockResolvedValue(undefined);
  audio.Recording.createAsync
    .mockReset()
    .mockResolvedValue({ recording: { stopAndUnloadAsync: jest.fn(async () => {}) } });
});

describe('mounting the composer', () => {
  it('does not ask for the microphone', async () => {
    await mountComposer();

    expect(audio.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not open a recording audio session either, which is a prompt by another name', async () => {
    await mountComposer();

    expect(audio.setAudioModeAsync).not.toHaveBeenCalled();
  });
});

describe('pressing the mic', () => {
  it('asks for the microphone there and then', async () => {
    const { pressMic } = await mountComposer();

    await pressMic();

    expect(audio.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('asks before it opens the recording session, not after', async () => {
    const order: string[] = [];
    audio.requestPermissionsAsync.mockImplementation(async () => {
      order.push('ask');
      return { status: 'granted' };
    });
    audio.setAudioModeAsync.mockImplementation(async () => {
      order.push('audio-mode');
    });

    const { pressMic } = await mountComposer();
    await pressMic();

    expect(order).toEqual(['ask', 'audio-mode']);
  });

  it('records only once permission is granted', async () => {
    const { pressMic } = await mountComposer();

    await pressMic();

    expect(audio.Recording.createAsync).toHaveBeenCalledTimes(1);
  });

  it('records nothing when the microphone is refused', async () => {
    audio.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const { pressMic } = await mountComposer();

    await pressMic();

    expect(audio.Recording.createAsync).not.toHaveBeenCalled();
  });
});
