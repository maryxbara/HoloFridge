/**
 * Keeps the chat composer visible above the keyboard for the scoped Holo chats.
 *
 * Those chats are presented as full-screen react-native `Modal`s, and
 * `KeyboardAwareScrollView`'s own scroll-into-view does not reach a field inside
 * a modal: the keyboard comes up over the composer and the user cannot see what
 * they are typing. This hook does the same job with plain RN keyboard events and
 * the composer's measured position, both of which work inside a modal — the
 * panels switch the library's handling off (`enabled={false}`) so the two never
 * fight over the same scroll offset.
 *
 * Two things are needed for the composer to clear the keyboard:
 *  - `keyboardSpacerHeight`, rendered as the last child of the scroll content, is
 *    the scroll range the lift needs. It replaces the spacer the library adds
 *    while it is enabled.
 *  - the scroll itself, which puts the composer `GAP` above the keyboard — on
 *    every keyboard appearance, and again whenever the field grows a line while
 *    the keyboard is up.
 *
 * Nothing here changes the layout while the keyboard is closed.
 */

import React from 'react';
import { Keyboard, Platform, View } from 'react-native';

/** Gap left between the composer and the top of the keyboard. */
const GAP = 16;

// iOS reports the keyboard before it animates, so the lift rides up with it.
// Android only has the "did" events.
const SHOW_EVENT = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE_EVENT = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

interface Options {
  /** The panel's scroll view — the one the composer lives in. */
  scrollViewRef: React.RefObject<{
    scrollTo: (options: { y: number; animated?: boolean }) => void;
  } | null>;
  /** Current scroll offset, which the scroll target is relative to. */
  getScrollOffset: () => number;
}

export function useComposerAboveKeyboard({ scrollViewRef, getScrollOffset }: Options) {
  const [keyboardSpacerHeight, setKeyboardSpacerHeight] = React.useState(0);
  // Screen y of the top edge of the keyboard, or 0 while it is closed.
  const keyboardTopRef = React.useRef(0);
  const composerRef = React.useRef<View>(null);

  // Read through refs so `align` never changes identity: it is an effect
  // dependency, and a new one on every render would re-run the lift on every
  // keystroke.
  const scrollViewRefRef = React.useRef(scrollViewRef);
  scrollViewRefRef.current = scrollViewRef;
  const getScrollOffsetRef = React.useRef(getScrollOffset);
  getScrollOffsetRef.current = getScrollOffset;

  const align = React.useCallback(() => {
    const keyboardTop = keyboardTopRef.current;
    if (!keyboardTop) return;
    // Measured rather than derived from layout: this is the composer where it
    // actually sits on screen, so the same maths holds whether the keyboard
    // overlays the panel or resizes it.
    composerRef.current?.measureInWindow((_x, y, _width, height) => {
      const hidden = y + height + GAP - keyboardTop;
      if (hidden <= 1) return;
      scrollViewRefRef.current.current?.scrollTo({
        y: Math.max(0, getScrollOffsetRef.current() + hidden),
        animated: true,
      });
    });
  }, []);

  React.useEffect(() => {
    const show = Keyboard.addListener(SHOW_EVENT, (event) => {
      keyboardTopRef.current = event.endCoordinates.screenY;
      setKeyboardSpacerHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(HIDE_EVENT, () => {
      keyboardTopRef.current = 0;
      setKeyboardSpacerHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Runs once the spacer above is on screen, so the composer is measured where
  // it will settle rather than where it was before the scroll range grew.
  React.useEffect(() => {
    if (keyboardSpacerHeight === 0) return;
    const frame = requestAnimationFrame(align);
    return () => cancelAnimationFrame(frame);
  }, [align, keyboardSpacerHeight]);

  const onComposerLayout = React.useCallback(() => {
    if (keyboardTopRef.current) align();
  }, [align]);

  return { composerRef, onComposerLayout, keyboardSpacerHeight };
}

export default useComposerAboveKeyboard;
