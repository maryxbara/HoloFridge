/**
 * Safe useIsFocused hook
 * Returns true when the screen is focused, or true if not inside a navigator
 * (e.g., when rendered in a modal or overlay that doesn't have navigation context).
 */

import { useContext, useState, useEffect } from 'react';
import { NavigationContext } from '@react-navigation/native';

/**
 * A version of useIsFocused that safely returns true when the component
 * is rendered outside a navigation context (modals, overlays, etc.).
 * 
 * Unlike useIsFocused from @react-navigation/native, this hook does not
 * throw when used outside a NavigationContainer.
 */
export function useSafeIsFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [isFocused, setIsFocused] = useState(() => navigation?.isFocused() ?? true);

  useEffect(() => {
    if (!navigation) {
      // Not inside a navigator — assume always focused (visible)
      setIsFocused(true);
      return;
    }

    // Sync initial state
    setIsFocused(navigation.isFocused());

    // Subscribe to focus changes
    const unsubscribeFocus = navigation.addListener('focus', () => {
      setIsFocused(true);
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      setIsFocused(false);
    });

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation]);

  return isFocused;
}
