/**
 * Voice scan stops recording at 30 seconds, as if the user had tapped stop, and
 * shows the time against that limit under the progress bar. Thirty seconds of
 * speech keeps the transcript inside the parse call's 1,500-token input.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

const mockStop = jest.fn(async () => {});
const mockPost = jest.fn();

jest.mock('@/services/voiceAudio', () => ({
  Audio: {
    requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    setAudioModeAsync: jest.fn(async () => {}),
    Recording: {
      createAsync: jest.fn(async () => ({
        recording: {
          stopAndUnloadAsync: mockStop,
          getStatusAsync: jest.fn(async () => ({ isRecording: true, durationMillis: 30_000 })),
          getURI: () => 'file:///voice.m4a',
        },
      })),
    },
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
  },
}));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: jest.fn(async () => 'A'.repeat(4096)) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }) }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
  useIsFocused: () => true,
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#aaa', deepTurquoise: '#32C0B5' } }),
}));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: any) => children }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: any) => children }));
jest.mock('@/services/api', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: () => ({ session: { access_token: 't' } }) }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: () => ({ language: 'en' }) }));
jest.mock('@/store/useScanStore', () => ({ useScanStore: (select: (s: any) => unknown) => select({ setMultiScanResult: jest.fn(), setTargetMode: jest.fn(), setCaptureSource: jest.fn() }) }));
jest.mock('@/services/limitErrorToast', () => ({
  parseLimitError: () => null,
  limitRefusalMessage: () => null,
  toLimitAwareError: (e: unknown) => e,
  LimitRefusedError: class extends Error {},
  isLimitRefusedError: () => false,
}));
jest.mock('@/utils/productDetection', () => ({ getProductCategory: () => ({ location: 'fridge', category: 'other' }) }));
jest.mock('@/utils/usedIngredientDrafts', () => ({ usedDraftsFromScan: (d: unknown) => d }));
jest.mock('@/components/inventory/useUsedIngredientsAddMore', () => ({ handBackUsedDrafts: jest.fn() }));

import { HoloVoiceScreen } from '../HoloVoiceScreen';

let tree: TestRenderer.ReactTestRenderer;

function texts(): string[] {
  return tree.root.findAllByType(Text).map((node) => {
    const children = ([] as unknown[]).concat(node.props.children);
    return children.join('');
  });
}

async function pressMic() {
  const button = tree.root.findAll((node) => typeof node.props.onPress === 'function' && node.props.disabled !== undefined)[0];
  await act(async () => {
    await button.props.onPress();
  });
}

async function advance(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
  }
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPost.mockImplementation(async (path: string) =>
    path === '/api/voice/stt' ? { success: true, data: { text: 'milk and eggs' } } : { success: true, data: { items: [{ name: 'Milk' }] } },
  );
  await act(async () => {
    tree = TestRenderer.create(<HoloVoiceScreen />);
  });
});

afterEach(async () => {
  await act(async () => tree.unmount());
  jest.useRealTimers();
});

it('shows the time against the 30-second limit while listening', async () => {
  await pressMic();
  expect(texts()).toContain('0:00 / 0:30');

  await advance(12);

  expect(texts()).toContain('0:12 / 0:30');
  expect(mockStop).not.toHaveBeenCalled();
});

it('stops and transcribes at 0:30 without a tap', async () => {
  await pressMic();

  await advance(30);

  expect(mockStop).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith('/api/voice/stt', expect.anything(), 't', undefined, { userAction: true });
});

it('shows no clock before recording starts', () => {
  expect(texts().some((line) => line.includes('/ 0:30'))).toBe(false);
});
