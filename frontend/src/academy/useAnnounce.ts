/**
 * Says a result out loud to VoiceOver when it appears. iOS ignores
 * accessibilityLiveRegion and the alert role, so it is announced there;
 * Android reads the live region by itself and is left alone.
 */

import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useAnnounce(text: string | null | undefined): void {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}
