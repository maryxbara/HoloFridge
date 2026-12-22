/**
 * Add Item opened with mode "barcode" (Home quick action, onboarding) runs the
 * Barcode tile flow in place: the live scanner reads the digits and looks them
 * up, on every plan that has scan.barcode. It used to open the Scan screen's
 * barcode mode, a photo scan that is Premium.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockScanBarcode = jest.fn();
const mockScanItems = jest.fn();
const mockNavigate = jest.fn();
const mockRoute: { params: { mode?: string } | undefined } = { params: undefined };
const mockPlan = { id: 'free' };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => mockRoute,
  useFocusEffect: () => undefined,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));
jest.mock('expo-camera', () => ({
  CameraView: function CameraView() {
    return null;
  },
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Modal', () => ({ Modal: () => null }));
jest.mock('@/components/ui/KeyboardAwareScrollView', () => ({ KeyboardAwareScrollView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/TextInput', () => ({ TextInput: () => null }));
jest.mock('@/components/ui/Button', () => ({ Button: () => null }));
jest.mock('@/components/ui/PermissionDenied', () => ({ PermissionDenied: () => null }));
jest.mock('@/components/ui/HoloEmoji', () => ({ HoloEmoji: () => null }));
jest.mock('@/components/ui/EmojiGrid', () => ({ EmojiGrid: () => null }));
jest.mock('@/components/EmojiPicker/EmojiPicker', () => ({ ALL_PICKER_EMOJI_IDS: [] }));
jest.mock('@/components/ui/ScrollArrows', () => ({ ScrollArrows: () => null }));
jest.mock('@/components/ui/HoloScanLoadingOverlay', () => ({ HoloScanLoadingOverlay: () => null }));
jest.mock('@/components/food/ProductSuggestionChips', () => ({ ProductSuggestionChips: () => null }));
jest.mock('@/services/productBaseSearchService', () => ({ inventoryCategoryForOff: () => 'other', searchProductBase: jest.fn(async () => []) }));
jest.mock('@/components/ui/ReceiptItemsModal', () => ({ ReceiptItemsModal: () => null }));
jest.mock('@/hooks/useScrollArrows', () => ({ useScrollArrows: () => ({ scrollRef: { current: null }, scrollProps: {}, arrowProps: {} }) }));
jest.mock('@/hooks/useSystemPermission', () => ({ useSystemPermission: () => 'granted' }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ isLight: false, colors: new Proxy({}, { get: () => '#123456' }) }),
}));
jest.mock('@/hooks/useMeasurementSystem', () => ({ useMeasurementSystem: () => ({ translateUnit: (u: string) => u }) }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: () => ({ addItem: jest.fn() }) }));
jest.mock('@/store/useJustAddedStore', () => ({ useJustAddedStore: { getState: () => ({ confirm: jest.fn() }) } }));
jest.mock('@/features/subscription/useInventoryLimitGate', () => ({ useInventoryLimitGate: () => jest.fn() }));
jest.mock('@/features/subscription/inventoryLimit', () => ({ isInventoryLimitError: () => false }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: () => ({ isPremium: mockPlan.id === 'premium' }) }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: mockPlan.id }) }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null, TourScrollHost: () => null }));
jest.mock('@/services/productDetectionService', () => ({
  productDetectionService: {
    scanBarcode: (...args: unknown[]) => mockScanBarcode(...args),
    scanItems: (...args: unknown[]) => mockScanItems(...args),
  },
}));

import { AddItemScreen } from '../AddItemScreen';

describe('Add Item opened with mode "barcode"', () => {
  beforeEach(() => {
    mockRoute.params = { mode: 'barcode' };
    mockNavigate.mockClear();
    mockScanBarcode.mockReset().mockResolvedValue(null);
    mockScanItems.mockReset();
  });

  it.each(['free', 'standard'])('on %s opens the plan page for Premium instead of the scanner', async (plan) => {
    mockPlan.id = plan;
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<AddItemScreen />);
    });

    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
    expect(r.root.findAll((n) => (n.type as { name?: string }).name === 'CameraView')).toHaveLength(0);
    expect(mockScanBarcode).not.toHaveBeenCalled();

    act(() => r.unmount());
  });

  it.each(['premium'])('opens the live barcode scanner in place on %s and looks the digits up', async (plan) => {
    mockPlan.id = plan;
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<AddItemScreen />);
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('Scan', expect.anything());
    expect(mockNavigate).not.toHaveBeenCalledWith('Pricing', expect.anything());
    const camera = r.root.findAll((n) => (n.type as { name?: string }).name === 'CameraView');
    expect(camera).toHaveLength(1);

    await act(async () => {
      await camera[0].props.onBarcodeScanned({ type: 'ean13', data: '4006381333931' });
    });
    expect(mockScanBarcode).toHaveBeenCalledWith('4006381333931');
    expect(mockScanItems).not.toHaveBeenCalled();

    act(() => r.unmount());
  });
});
