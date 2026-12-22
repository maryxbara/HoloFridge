/**
 * Mobile Detection Utility
 * Detects if the device is mobile based on user agent and viewport
 */

import { Platform, Dimensions } from 'react-native';

/**
 * Checks if the current device is mobile
 * Uses platform detection and viewport heuristics
 * @returns true if mobile device, false otherwise
 */
export const isMobile = (): boolean => {
  // React Native: check Platform
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    return true;
  }

  // Web fallback: check viewport width
  if (Platform.OS === 'web') {
    const { width } = Dimensions.get('window');
    // Consider devices with width < 768px as mobile
    if (width < 768) {
      return true;
    }

    // Check user agent for mobile indicators
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const mobileRegex = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
      return mobileRegex.test(ua);
    }
  }

  return false;
};

/**
 * Checks if the device is a tablet
 * @returns true if tablet, false otherwise
 */
export const isTablet = (): boolean => {
  if (Platform.OS === 'web') {
    const { width } = Dimensions.get('window');
    // Tablets typically have width between 768px and 1024px
    return width >= 768 && width <= 1024;
  }

  // For React Native, check if it's an iPad
  if (Platform.OS === 'ios') {
    const { width, height } = Dimensions.get('window');
    const aspectRatio = Math.max(width, height) / Math.min(width, height);
    // iPads typically have aspect ratio close to 4:3 (1.33) or 3:2 (1.5)
    return aspectRatio < 1.6 && Math.min(width, height) >= 768;
  }

  return false;
};

/**
 * Checks if the device is iOS
 * @returns true if iOS, false otherwise
 */
export const isIOS = (): boolean => {
  return Platform.OS === 'ios';
};

/**
 * Checks if the device is Android
 * @returns true if Android, false otherwise
 */
export const isAndroid = (): boolean => {
  return Platform.OS === 'android';
};

/**
 * Gets the device type as a string
 * @returns 'mobile' | 'tablet' | 'desktop'
 */
export const getDeviceType = (): 'mobile' | 'tablet' | 'desktop' => {
  if (isTablet()) return 'tablet';
  if (isMobile()) return 'mobile';
  return 'desktop';
};

