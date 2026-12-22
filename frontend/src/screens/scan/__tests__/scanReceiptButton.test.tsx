/**
 * The Scan screen's Receipt button hands over to Add Item, where a receipt is
 * read into a review list with Add to fridge. The Scan screen's own receipt
 * mode only listed what it read, with no way to add it.
 */

import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockReplace = jest.fn();
const mockScanItems = jest.fn();

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: mockReplace }),
  useRoute: () => ({ params: { mode: 'barcode' } }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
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
jest.mock('@/services/productDetectionService', () => ({
  productDetectionService: { scanItems: (...args: unknown[]) => mockScanItems(...args) },
}));
jest.mock('@/services/limitErrorToast', () => ({ isLimitRefusedError: () => false }));
jest.mock('@/utils/usedIngredientDrafts', () => ({ usedDraftsFromScan: () => [] }));
jest.mock('@/components/inventory/useUsedIngredientsAddMore', () => ({ handBackUsedDrafts: jest.fn() }));

import { ScanScreen } from '../ScanScreen';

describe('Scan screen → Receipt', () => {
  it('opens the Add Item receipt flow instead of a read-only receipt mode', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<ScanScreen />);
    });

    const receipt = r.root.findAllByType(TouchableOpacity).find((n) =>
      n.findAllByType(Text).some((t) => t.props.children === 'scan.receipt'),
    );
    expect(receipt).toBeDefined();

    act(() => receipt!.props.onPress());
    expect(mockReplace).toHaveBeenCalledWith('AddItem', { mode: 'receipt' });
    expect(mockScanItems).not.toHaveBeenCalled();

    act(() => r.unmount());
  });
});
