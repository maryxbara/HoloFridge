/**
 * KeyboardAvoidingView (✓ bar aware)
 *
 * Drop-in replacement for `react-native-keyboard-controller`'s
 * `KeyboardAvoidingView`, which lifts content by the keyboard's own height only.
 * While a numeric field is handed to the ✓ bar the bar takes a strip above the
 * keyboard as well, so this wrapper adds the bar's height to
 * `keyboardVerticalOffset` and the field stays clear of it. The allowance is zero
 * whenever no bar is on screen, which is every text field.
 *
 * Any `keyboardVerticalOffset` a screen passes is preserved and added on top.
 */

import React, { forwardRef } from 'react';
import { KeyboardAvoidingView as KCKeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useKeyboardBarHeight } from './KeyboardBar';

type KeyboardAvoidingViewProps = React.ComponentProps<typeof KCKeyboardAvoidingView>;

export const KeyboardAvoidingView = forwardRef<
  React.ElementRef<typeof KCKeyboardAvoidingView>,
  KeyboardAvoidingViewProps
>(({ keyboardVerticalOffset = 0, ...props }, ref) => {
  // Zero unless a numeric field is currently handed to the ✓ bar.
  const barHeight = useKeyboardBarHeight();

  return (
    <KCKeyboardAvoidingView
      ref={ref}
      keyboardVerticalOffset={keyboardVerticalOffset + barHeight}
      {...props}
    />
  );
});

KeyboardAvoidingView.displayName = 'KeyboardAvoidingView';

export default KeyboardAvoidingView;
