/**
 * AmountTextInput — numeric amount input that selects its whole value when it
 * receives focus, so the first keystroke replaces the old value.
 *
 * `selectTextOnFocus` alone is unreliable on iOS numeric keyboards (especially
 * combined with `autoFocus`), so the selection is applied explicitly and then
 * released, letting subsequent taps place the cursor normally. If the field is
 * left empty on blur, the value it had when focus was received is restored.
 */

import React, { forwardRef, useCallback, useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { TextInput } from '@/components/ui/TextInput';

type FocusEventArg = Parameters<NonNullable<TextInputProps['onFocus']>>[0];
type BlurEventArg = Parameters<NonNullable<TextInputProps['onBlur']>>[0];

export const AmountTextInput = forwardRef<TextInput, TextInputProps>(
  ({ value, onChangeText, onFocus, onBlur, ...rest }, ref) => {
    const valueAtFocusRef = useRef('');
    const [selection, setSelection] = useState<{ start: number; end: number } | undefined>(
      undefined,
    );

    const handleFocus = useCallback(
      (e: FocusEventArg) => {
        const current = value ?? '';
        valueAtFocusRef.current = current;
        setSelection({ start: 0, end: current.length });
        // Release the controlled selection shortly after; the native selection
        // stays in place, and later taps position the cursor normally.
        setTimeout(() => setSelection(undefined), 100);
        onFocus?.(e);
      },
      [value, onFocus],
    );

    const handleChangeText = useCallback(
      (text: string) => {
        setSelection(undefined);
        onChangeText?.(text);
      },
      [onChangeText],
    );

    const handleBlur = useCallback(
      (e: BlurEventArg) => {
        if (!value || value.trim().length === 0) {
          onChangeText?.(valueAtFocusRef.current);
        }
        onBlur?.(e);
      },
      [value, onChangeText, onBlur],
    );

    return (
      <TextInput
        ref={ref}
        {...rest}
        value={value}
        onChangeText={handleChangeText}
        selection={selection}
        selectTextOnFocus
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    );
  },
);

AmountTextInput.displayName = 'AmountTextInput';

export default AmountTextInput;
