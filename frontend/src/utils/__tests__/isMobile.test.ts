/**
 * isMobile Utility Tests
 * Tests for mobile device detection
 */

import { Platform, Dimensions } from 'react-native';
import { isMobile, isTablet, isIOS, isAndroid, getDeviceType } from '../isMobile';

// Mock React Native modules
jest.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
  },
  Dimensions: {
    get: jest.fn(() => ({ width: 375, height: 667 })),
  },
}));

describe('isMobile', () => {
  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();
  });

  describe('isMobile()', () => {
    it('should return true for iOS', () => {
      (Platform as any).OS = 'ios';
      expect(isMobile()).toBe(true);
    });

    it('should return true for Android', () => {
      (Platform as any).OS = 'android';
      expect(isMobile()).toBe(true);
    });

    it('should return false for web with large viewport', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 1024, height: 768 });
      
      // Mock navigator
      Object.defineProperty(global, 'navigator', {
        value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        writable: true,
      });
      
      expect(isMobile()).toBe(false);
    });

    it('should return true for web with small viewport', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 375, height: 667 });
      
      expect(isMobile()).toBe(true);
    });

    it('should return true for web with mobile user agent', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 1024, height: 768 });
      
      // Mock mobile user agent
      Object.defineProperty(global, 'navigator', {
        value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)' },
        writable: true,
      });
      
      expect(isMobile()).toBe(true);
    });
  });

  describe('isTablet()', () => {
    it('should return false for small mobile viewport', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 375, height: 667 });
      
      expect(isTablet()).toBe(false);
    });

    it('should return true for tablet-sized viewport', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 768, height: 1024 });
      
      expect(isTablet()).toBe(true);
    });

    it('should return false for desktop viewport', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 1920, height: 1080 });
      
      expect(isTablet()).toBe(false);
    });

    it('should detect iPad based on aspect ratio', () => {
      (Platform as any).OS = 'ios';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 768, height: 1024 });
      
      expect(isTablet()).toBe(true);
    });
  });

  describe('isIOS()', () => {
    it('should return true for iOS platform', () => {
      (Platform as any).OS = 'ios';
      expect(isIOS()).toBe(true);
    });

    it('should return false for non-iOS platforms', () => {
      (Platform as any).OS = 'android';
      expect(isIOS()).toBe(false);
    });
  });

  describe('isAndroid()', () => {
    it('should return true for Android platform', () => {
      (Platform as any).OS = 'android';
      expect(isAndroid()).toBe(true);
    });

    it('should return false for non-Android platforms', () => {
      (Platform as any).OS = 'ios';
      expect(isAndroid()).toBe(false);
    });
  });

  describe('getDeviceType()', () => {
    it('should return "mobile" for mobile devices', () => {
      (Platform as any).OS = 'ios';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 375, height: 667 });
      
      expect(getDeviceType()).toBe('mobile');
    });

    it('should return "tablet" for tablets', () => {
      (Platform as any).OS = 'ios';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 768, height: 1024 });
      
      expect(getDeviceType()).toBe('tablet');
    });

    it('should return "desktop" for desktop', () => {
      (Platform as any).OS = 'web';
      (Dimensions.get as jest.Mock).mockReturnValue({ width: 1920, height: 1080 });
      
      Object.defineProperty(global, 'navigator', {
        value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        writable: true,
      });
      
      expect(getDeviceType()).toBe('desktop');
    });
  });
});

