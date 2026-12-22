/**
 * Add Item → Scan Receipt runs straight from the method list. The receipt list
 * used to be mounted only in the form view, so a scan that read every product
 * ended on the method list with nothing shown.
 */

import React from 'react';
import { Platform, TouchableOpacity } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockReceiptModalProps: Array<{ visible: boolean; items: unknown[] }> = [];
const mockScanReceipt = jest.fn();
const mockNavigate = jest.fn();
const mockRoute: { params: { mode?: string } | undefined } = { params: undefined };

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
  launchCameraAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///receipt.jpg' }] })),
}));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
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
jest.mock('@/components/ui/ReceiptItemsModal', () => ({
  ReceiptItemsModal: (props: { visible: boolean; items: unknown[] }) => {
    mockReceiptModalProps.push({ visible: props.visible, items: props.items });
    return null;
  },
}));
jest.mock('@/hooks/useScrollArrows', () => ({ useScrollArrows: () => ({ scrollRef: { current: null }, scrollProps: {}, arrowProps: {} }) }));
jest.mock('@/hooks/useSystemPermission', () => ({ useSystemPermission: () => ({ status: 'granted', request: jest.fn(), openSettings: jest.fn() }) }));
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
jest.mock('@/store/useUserStore', () => ({ useUserStore: () => ({ isPremium: true }) }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: 'premium' }) }));
jest.mock('@/features/tour', () => ({ TourAnchor: () => null, TourScrollHost: () => null }));
jest.mock('@/services/productDetectionService', () => ({
  productDetectionService: { scanReceipt: (...args: unknown[]) => mockScanReceipt(...args) },
}));

import { AddItemScreen } from '../AddItemScreen';

describe('Add Item → Scan Receipt', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReceiptModalProps.length = 0;
    mockRoute.params = undefined;
    mockNavigate.mockClear();
    mockScanReceipt.mockClear();
    mockScanReceipt.mockResolvedValue([
      { id: 'receipt-item-0', name: 'Apple', category: 'vegetables_fruits', location: 'fridge', quantity: 2, unit: 'pcs', expiration_date: null, is_open: false, price_per_unit: 0.5, selected: true },
      { id: 'receipt-item-1', name: 'Milk', category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'pcs', expiration_date: null, is_open: false, price_per_unit: 1.5, selected: true },
    ]);
  });
  afterEach(() => jest.useRealTimers());

  it('opens the receipt list from the method list once the scan read products', async () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<AddItemScreen />);
    });

    const cards = r.root.findAllByType(TouchableOpacity).filter((n) => {
      try {
        return n.findAll((c) => c.props.children === 'inventory.methodSelection.receiptTitle').length > 0;
      } catch {
        return false;
      }
    });
    expect(cards.length).toBeGreaterThan(0);

    await act(async () => {
      cards[cards.length - 1].props.onPress();
    });
    expect(mockScanReceipt).toHaveBeenCalledWith('file:///receipt.jpg');

    await act(async () => {
      jest.advanceTimersByTime(Platform.OS === 'ios' ? 400 : 0);
    });

    const last = mockReceiptModalProps[mockReceiptModalProps.length - 1];
    expect(last.visible).toBe(true);
    expect(last.items).toHaveLength(2);

    act(() => r.unmount());
  });

  it('opened with mode "receipt" (onboarding, quick action) runs the same flow in place', async () => {
    mockRoute.params = { mode: 'receipt' };
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<AddItemScreen />);
    });
    expect(mockScanReceipt).toHaveBeenCalledWith('file:///receipt.jpg');
    expect(mockNavigate).not.toHaveBeenCalledWith('Scan', expect.anything());

    await act(async () => {
      jest.advanceTimersByTime(Platform.OS === 'ios' ? 400 : 0);
    });

    const last = mockReceiptModalProps[mockReceiptModalProps.length - 1];
    expect(last.visible).toBe(true);
    expect(last.items).toHaveLength(2);

    act(() => r.unmount());
  });
});
