/**
 * The Scan screen stays mounted under Scan results. Its camera stops while it
 * is covered and starts again when the user comes back: iOS through
 * CameraView's `active` prop, Android by pausing and resuming the preview.
 */

import React from 'react';
import { Platform, TouchableOpacity } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

let mockFocused = true;
const mockPausePreview = jest.fn(() => Promise.resolve());
const mockResumePreview = jest.fn(() => Promise.resolve());

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => ({ params: { mode: 'multi' } }),
  useIsFocused: () => mockFocused,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-camera', () => {
  const ReactActual = jest.requireActual('react');
  const CameraView = ReactActual.forwardRef((_props: unknown, ref: unknown) => {
    ReactActual.useImperativeHandle(ref, () => ({
      pausePreview: mockPausePreview,
      resumePreview: mockResumePreview,
    }));
    return null;
  });
  return { CameraView, useCameraPermissions: () => [{ granted: true }, jest.fn()] };
});
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn(), MediaTypeOptions: { Images: 'Images' } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => ({ Button: () => null }));
jest.mock('@/components/ui/PermissionDenied', () => ({ PermissionDenied: () => null }));
jest.mock('@/components/ui/HoloScanLoadingOverlay', () => ({ HoloScanLoadingOverlay: () => null }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#123456' }) }) }));
jest.mock('@/hooks/useSystemPermission', () => ({ useSystemPermission: () => 'granted' }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null }));
jest.mock('@/services/productDetectionService', () => ({ productDetectionService: { scanItems: jest.fn() } }));
jest.mock('@/services/limitErrorToast', () => ({ isLimitRefusedError: () => false }));
jest.mock('@/utils/usedIngredientDrafts', () => ({ usedDraftsFromScan: () => [] }));
jest.mock('@/components/inventory/useUsedIngredientsAddMore', () => ({ handBackUsedDrafts: jest.fn() }));

import { Ionicons } from '@expo/vector-icons';
import { CameraView } from 'expo-camera';
import { ScanScreen } from '../ScanScreen';

const realOS = Platform.OS;
const setOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
};

let mounted: TestRenderer.ReactTestRenderer | null = null;

const render = () => {
  act(() => {
    mounted = TestRenderer.create(<ScanScreen />);
  });
  return mounted!;
};

const setFocus = (r: TestRenderer.ReactTestRenderer, focused: boolean) => {
  mockFocused = focused;
  act(() => r.update(<ScanScreen />));
};

const flashIcon = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Ionicons as any)
    .map((n) => n.props.name)
    .find((name) => name === 'flash' || name === 'flash-off');

const torchProp = (r: TestRenderer.ReactTestRenderer) => r.root.findByType(CameraView as any).props.enableTorch;

const turnFlashOn = (r: TestRenderer.ReactTestRenderer) => {
  const button = r.root
    .findAllByType(TouchableOpacity)
    .find((n) => n.findAllByType(Ionicons as any).some((i) => i.props.name === 'flash-off'));
  act(() => button!.props.onPress());
};

describe('Scan screen camera follows focus', () => {
  beforeEach(() => {
    mockFocused = true;
    mockPausePreview.mockClear();
    mockResumePreview.mockClear();
  });
  afterEach(() => {
    // The scan-frame pulse loops while mounted; a failed expectation must not leave it running.
    if (mounted) act(() => mounted!.unmount());
    mounted = null;
    setOS(realOS);
  });

  it('iOS: the camera session is active only while the screen is focused', () => {
    setOS('ios');
    const r = render();
    const active = () => r.root.findByType(CameraView as any).props.active;

    expect(active()).toBe(true);
    setFocus(r, false);
    expect(active()).toBe(false);
    setFocus(r, true);
    expect(active()).toBe(true);
    expect(mockPausePreview).not.toHaveBeenCalled();
    expect(mockResumePreview).not.toHaveBeenCalled();
  });

  it('Android: the preview pauses when covered and resumes on return, not on mount', () => {
    setOS('android');
    const r = render();
    expect(mockPausePreview).not.toHaveBeenCalled();
    expect(mockResumePreview).not.toHaveBeenCalled();

    setFocus(r, false);
    expect(mockPausePreview).toHaveBeenCalledTimes(1);
    expect(mockResumePreview).not.toHaveBeenCalled();

    setFocus(r, true);
    expect(mockResumePreview).toHaveBeenCalledTimes(1);
    expect(mockPausePreview).toHaveBeenCalledTimes(1);
  });

  it('iOS: the flash switches off when Scan is covered, so icon and torch match on return', () => {
    setOS('ios');
    const r = render();
    turnFlashOn(r);
    expect(flashIcon(r)).toBe('flash');
    expect(torchProp(r)).toBe(true);

    setFocus(r, false);
    expect(torchProp(r)).toBe(false);
    expect(flashIcon(r)).toBe('flash-off');

    setFocus(r, true);
    expect(torchProp(r)).toBe(false);
    expect(flashIcon(r)).toBe('flash-off');
  });

  it('Android: the flash stays on across results and back; the camera re-applies it on reopen', () => {
    setOS('android');
    const r = render();
    turnFlashOn(r);

    setFocus(r, false);
    setFocus(r, true);
    expect(torchProp(r)).toBe(true);
    expect(flashIcon(r)).toBe('flash');
  });
});
