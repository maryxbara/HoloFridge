/**
 * useKeyboardVisible — whether the software keyboard is currently up.
 *
 * Screens use it to drop the bottom spacing they only need while the keyboard is
 * hidden (tab-bar clearance, breathing room under a composer). Left in place, that
 * spacing pushes the focused input below the fold once the keyboard lifts the
 * content, so the user can't see what they are typing.
 *
 * iOS gets the `will` events so the layout change rides along with the keyboard
 * animation instead of snapping after it; Android only reports `did`.
 */

import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

export const useKeyboardVisible = (): boolean => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));

    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return visible;
};

export default useKeyboardVisible;
