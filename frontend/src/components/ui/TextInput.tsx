/**
 * TextInput (keyboard-bar aware)
 *
 * Drop-in replacement for react-native's `TextInput`. Every field behaves
 * exactly like the react-native one: the user types into this field, with its
 * own caret, so tapping into the text, selecting and copying all work natively.
 * Keeping the field visible while the keyboard is up is the job of the screen's
 * `KeyboardAwareScrollView`, which scrolls it above the keyboard.
 *
 * Numeric fields do one thing extra. A number pad has no return key, so while
 * one of them has focus the ✓ bar is raised above the keyboard as the way to
 * close it (see `KeyboardBar`). The bar is a button and nothing else — the caret
 * and the text stay here on the page.
 *
 * Screens whose input already sits above the keyboard suppress the bar with
 * `useHideKeyboardBar` (the chat composers do).
 */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { TextInput as RNTextInput, type TextInputProps } from 'react-native';
import {
  beginKeyboardBarSession,
  endKeyboardBarSession,
  useIsKeyboardBarHidden,
} from './KeyboardBar';

export type { TextInputProps };

type FocusEventArg = Parameters<NonNullable<TextInputProps['onFocus']>>[0];
type BlurEventArg = Parameters<NonNullable<TextInputProps['onBlur']>>[0];

/** Keyboards with no return key, which therefore need the bar's ✓ to be closed. */
const NUMBER_PAD_TYPES: readonly TextInputProps['keyboardType'][] = [
  'numeric',
  'decimal-pad',
  'number-pad',
  'phone-pad',
];

export const TextInput = forwardRef<RNTextInput, TextInputProps>((props, ref) => {
  const { onFocus, onBlur, editable, showSoftInputOnFocus, keyboardType, placeholder, ...rest } =
    props;

  const isBarHidden = useIsKeyboardBarHidden();

  const inputRef = useRef<RNTextInput | null>(null);
  useImperativeHandle(ref, () => inputRef.current as RNTextInput, []);

  const tokenRef = useRef(0);

  const endSession = useCallback(() => {
    if (tokenRef.current === 0) return;
    endKeyboardBarSession(tokenRef.current);
    tokenRef.current = 0;
  }, []);

  useEffect(() => endSession, [endSession]);

  const handleFocus = useCallback(
    (event: FocusEventArg) => {
      onFocus?.(event);

      const needsBar =
        NUMBER_PAD_TYPES.includes(keyboardType) &&
        !isBarHidden &&
        editable !== false &&
        showSoftInputOnFocus !== false;
      if (!needsBar || tokenRef.current !== 0) return;

      tokenRef.current = beginKeyboardBarSession();
    },
    [editable, isBarHidden, keyboardType, onFocus, showSoftInputOnFocus],
  );

  const handleBlur = useCallback(
    (event: BlurEventArg) => {
      endSession();
      onBlur?.(event);
    },
    [endSession, onBlur],
  );

  return (
    <RNTextInput
      ref={inputRef}
      {...rest}
      onFocus={handleFocus}
      onBlur={handleBlur}
      editable={editable}
      showSoftInputOnFocus={showSoftInputOnFocus}
      keyboardType={keyboardType}
      placeholder={placeholder}
    />
  );
});

TextInput.displayName = 'TextInput';

export type TextInput = RNTextInput;

export default TextInput;
