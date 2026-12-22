/**
 * KeyboardAwareScrollView (Done-bar aware)
 *
 * Drop-in replacement for a plain `ScrollView` for any screen that contains text
 * inputs. Unlike a bare `KeyboardAvoidingView`, this component automatically
 * scrolls the *focused* input into view above the keyboard, so what the user is
 * typing is never hidden — no matter where the input sits in a long, scrollable
 * form (e.g. editing a quantity halfway down a shopping list).
 *
 * `bottomOffset` (and the matching `extraKeyboardSpace`) defaults to a little
 * breathing room above the keyboard, plus the height of the ✓ bar on the numeric
 * fields that use it — the bar reports 0 for everything else, so text fields sit
 * directly above the keyboard. Screens can still override either prop.
 *
 * `react-native-keyboard-controller`'s scroll-into-view breaks when the content
 * container uses `flexGrow: 1` / `flex: 1` without a height floor: the keyboard
 * spacer then redistributes layout instead of extending the scroll range, and
 * the focused field stays under the Done bar (login/register is the classic
 * case). We lock `minHeight` to the viewport height on every layout so that
 * path stays scrollable on every screen without per-screen style edits.
 *
 * Because this component handles keyboard avoidance itself, screens using it
 * should NOT also wrap it in a `KeyboardAvoidingView` (that would double-lift the
 * content).
 */

import React, { forwardRef, useCallback, useMemo, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleProp, ViewStyle } from 'react-native';
import {
  KeyboardAwareScrollView as KCKeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';
import { withScrollActivity } from '@/hooks/scrollActivity';
import { useKeyboardBarHeight } from './KeyboardBar';

// A little extra gap so the caret sits comfortably above the keyboard.
const BREATHING_ROOM = 16;

export const KeyboardAwareScrollView = forwardRef<
  ScrollView,
  KeyboardAwareScrollViewProps
>(({ bottomOffset, extraKeyboardSpace, contentContainerStyle, onLayout, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd, ...props }, ref) => {
  // Zero unless a numeric field is currently handed to the ✓ bar.
  const barHeight = useKeyboardBarHeight();
  const resolvedBottomOffset = bottomOffset ?? barHeight + BREATHING_ROOM;

  // The spacer must be at least as tall as the scroll target clearance, or the
  // last field on a short form cannot actually reach `bottomOffset` above the
  // keyboard / Done bar.
  const resolvedExtraSpace = extraKeyboardSpace ?? resolvedBottomOffset;

  const [viewportHeight, setViewportHeight] = useState(0);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      setViewportHeight((prev) => (prev === next ? prev : next));
      onLayout?.(event);
    },
    [onLayout],
  );

  const resolvedContentStyle: StyleProp<ViewStyle> = [
    contentContainerStyle,
    viewportHeight > 0 ? { minHeight: viewportHeight } : null,
  ];

  // Holograms rest while this page moves, even when the screen did not spread
  // scrollActivityProps itself. Existing phase handlers still run after.
  const scrollPhase = useMemo(
    () =>
      withScrollActivity<NativeSyntheticEvent<NativeScrollEvent>>({
        onScrollBeginDrag,
        onScrollEndDrag,
        onMomentumScrollBegin,
        onMomentumScrollEnd,
      }),
    [onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd],
  );

  return (
    <KCKeyboardAwareScrollView
      // keyboard-controller ≥1.21 types its ref as `ScrollView &
      // { assureFocusedInputVisible }`. Screens hold a plain `ScrollView` ref,
      // which the instance satisfies, so the public contract stays `ScrollView`.
      ref={ref as React.Ref<KeyboardAwareScrollViewRef>}
      {...props}
      {...scrollPhase}
      bottomOffset={resolvedBottomOffset}
      extraKeyboardSpace={resolvedExtraSpace}
      contentContainerStyle={resolvedContentStyle}
      onLayout={handleLayout}
    />
  );
});

KeyboardAwareScrollView.displayName = 'KeyboardAwareScrollView';

export default KeyboardAwareScrollView;
