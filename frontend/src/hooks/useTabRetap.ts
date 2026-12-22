/**
 * useTabRetap — runs `onRetap` when the user taps the tab-bar icon of the tab
 * they are already on.
 *
 * Scrolling back to the top is already handled by React Navigation's
 * `useScrollToTop`; this hook is for the other half of "bring me back to the
 * beginning of the page": folding whatever in-page sub-view the user opened
 * (Shopping's in-store mode, Profile's "All settings", the Recipes library
 * fold, the fridge search). Each screen decides what its own beginning is.
 *
 * Only a tab navigator emits `tabPress`, so the stack-mounted copies of these
 * screens (the Inventory page, Shopping opened from Add item) never fire it.
 */

import React from 'react';
import { useNavigation } from '@react-navigation/native';

export function useTabRetap(onRetap: () => void): void {
  const navigation = useNavigation();
  const callback = React.useRef(onRetap);
  callback.current = onRetap;

  React.useEffect(() => {
    // Some screens are rendered in tests with a bare `{ navigate }` stub.
    if (typeof (navigation as any)?.addListener !== 'function') return;
    return (navigation as any).addListener('tabPress', (e: { defaultPrevented?: boolean }) => {
      if (e?.defaultPrevented || !navigation.isFocused()) return;
      callback.current();
    });
  }, [navigation]);
}

export default useTabRetap;
