/**
 * The ✓ keyboard accessory bar.
 *
 * Only numeric fields raise it. A number pad has no return key, so a quantity or
 * a price would otherwise leave the user with no way to close the keyboard; the
 * ✓ is that way out, and that is all the bar does. Every field in the app —
 * numeric ones included — keeps its own caret and is typed into directly on the
 * page; `KeyboardAwareScrollView` scrolls it above the keyboard and above this
 * bar, so the user can see the row they are editing.
 *
 * The bar used to host the field itself. It cannot: the library scrolls the
 * focused input into view only while that input sits inside the scroll view, and
 * an input parked in the bar reports no parent scroll view at all, so the row on
 * the page was never brought above the keyboard.
 *
 * The bar is built on `KeyboardStickyView` rather than the library's
 * `KeyboardToolbar` because the toolbar is locked to a single 42pt row and clips
 * its content.
 *
 * `useHideKeyboardBar` suppresses it outright, for screens whose own input
 * already sits above the keyboard.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { KeyboardController, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { useTheme } from '@/hooks/useTheme';

/** Height of the bar — the layout every screen budgets for. */
export const KEYBOARD_BAR_HEIGHT = 42;

/** Height of the ✓ button. */
const BUTTON_HEIGHT = 34;

// iOS 26 draws the keyboard with rounded corners, so the bar floats inset above
// it instead of spanning the full width — matching `KeyboardToolbar`.
const IS_FLOATING = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;
const OPENED_OFFSET = IS_FLOATING ? -11 : 0;
/** Gap the floating bar leaves between itself and the keyboard. */
const FLOATING_GAP = -OPENED_OFFSET;

/** The numeric field currently asking for the bar. */
type KeyboardBarField = {
  token: number;
};

interface KeyboardBarState {
  field: KeyboardBarField | null;
  /** Ids of every mounted bar in mount order; only the last one is on screen. */
  bars: number[];
  /** Number of screens currently asking for the bar to be hidden. */
  hiders: number;
  /** Measured height of the visible bar, so avoidance can reserve exactly that. */
  height: number;
  registerBar: (id: number) => void;
  unregisterBar: (id: number) => void;
  addHider: () => void;
  removeHider: () => void;
  setHeight: (height: number) => void;
}

const useKeyboardBarStore = create<KeyboardBarState>((set) => ({
  field: null,
  bars: [],
  hiders: 0,
  height: KEYBOARD_BAR_HEIGHT,
  registerBar: (id) => set((state) => ({ bars: [...state.bars, id] })),
  unregisterBar: (id) => set((state) => ({ bars: state.bars.filter((b) => b !== id) })),
  addHider: () => set((state) => ({ hiders: state.hiders + 1 })),
  removeHider: () => set((state) => ({ hiders: Math.max(0, state.hiders - 1) })),
  setHeight: (height) => set((state) => (state.height === height ? state : { height })),
}));

let nextToken = 1;
let nextBarId = 1;

/**
 * Raise the bar for a numeric field. Returns the token identifying the session,
 * which the caller passes back to end it.
 *
 * Called from `@/components/ui/TextInput` when it takes focus; screens never
 * call it directly.
 */
export function beginKeyboardBarSession(): number {
  const token = nextToken++;
  useKeyboardBarStore.setState({ field: { token } });
  return token;
}

/** Drop the bar (focus moved on, or the field unmounted). */
export function endKeyboardBarSession(token: number): void {
  useKeyboardBarStore.setState((state) =>
    state.field?.token === token ? { field: null } : state,
  );
}

/**
 * Hide the ✓ bar while `active` is true — for screens whose own input already
 * sits above the keyboard.
 */
export function useHideKeyboardBar(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const { addHider, removeHider } = useKeyboardBarStore.getState();
    addHider();
    return removeHider;
  }, [active]);
}

/** Whether the ✓ bar should render at all right now. */
export function useIsKeyboardBarHidden(): boolean {
  return useKeyboardBarStore((state) => state.hiders > 0);
}

/**
 * Height the bar currently occupies above the keyboard. Keyboard-avoiding views
 * reserve this much on top of the keyboard so the focused field clears the bar.
 *
 * The floating bar is lifted clear of the keyboard by `OPENED_OFFSET`, so it
 * reaches that much higher than its own height: reserving the height alone
 * leaves the top of the bar overlapping whatever sits above it.
 */
export function useKeyboardBarHeight(): number {
  const isHidden = useIsKeyboardBarHidden();
  const hasField = useKeyboardBarStore((state) => state.field !== null);
  const height = useKeyboardBarStore((state) => state.height);
  return isHidden || !hasField ? 0 : height + FLOATING_GAP;
}

// The filled turquoise ✓ that confirms the entry and closes the keyboard.
const DoneButton: React.FC = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={t('common.done', 'Done')}
      accessibilityHint={t('common.closeKeyboardHint', 'Closes the keyboard')}
      onPress={() => KeyboardController.dismiss()}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={styles.doneButtonContainer}
    >
      <View style={[styles.doneButton, { backgroundColor: colors.deepTurquoise }]}>
        <Text style={styles.checkmark}>✓</Text>
      </View>
    </TouchableOpacity>
  );
};

/**
 * The bar's contents as an ordinary row, for a surface that hosts the ✓ itself
 * rather than letting it float above the keyboard.
 *
 * A sheet whose bottom edge is already flush against the keyboard has nowhere to
 * put a floating bar: reserving a strip for one opens a band of backdrop between
 * the sheet and the keyboard, and the bar then sits in that band attached to
 * neither. Such a surface renders this at its own bottom edge instead, and
 * suppresses the floating bar with `useHideKeyboardBar` so there is still only
 * ever one ✓ on screen. Same button, same height, same dismissal.
 */
export const KeyboardDoneRow: React.FC = () => (
  <View style={styles.doneRow}>
    <View style={styles.spacer} />
    <DoneButton />
  </View>
);

/**
 * The bar itself. Rendered once at the app root and once inside every modal
 * (a modal is its own native view hierarchy, so the root bar is behind it); only
 * the top-most one shows the field.
 */
export const KeyboardBar: React.FC = () => {
  const { colors } = useTheme();
  const isHidden = useIsKeyboardBarHidden();

  const barIdRef = useRef(0);
  if (barIdRef.current === 0) {
    barIdRef.current = nextBarId++;
  }
  const barId = barIdRef.current;

  const field = useKeyboardBarStore((state) => state.field);
  const isTopBar = useKeyboardBarStore((state) => state.bars[state.bars.length - 1] === barId);
  const [barHeight, setBarHeight] = useState(KEYBOARD_BAR_HEIGHT);

  useEffect(() => {
    const { registerBar, unregisterBar } = useKeyboardBarStore.getState();
    registerBar(barId);
    return () => unregisterBar(barId);
  }, [barId]);

  const handleLayout = useCallback(
    (event: { nativeEvent: { layout: { height: number } } }) => {
      const next = Math.round(event.nativeEvent.layout.height);
      setBarHeight(next);
      if (isTopBar) useKeyboardBarStore.getState().setHeight(next);
    },
    [isTopBar],
  );

  useEffect(() => {
    if (!isTopBar) return;
    const { setHeight } = useKeyboardBarStore.getState();
    setHeight(barHeight);
    return () => setHeight(KEYBOARD_BAR_HEIGHT);
  }, [barHeight, isTopBar]);

  // No field has been handed over, so there is nothing to show and nothing to
  // dismiss: an empty bar would only float over the screen's own content.
  if (isHidden || !field || !isTopBar) {
    return null;
  }

  const background = colors.scheme === 'light' ? '#F5F7FA' : colors.surface;

  return (
    <KeyboardStickyView
      offset={{ closed: barHeight, opened: OPENED_OFFSET }}
      style={IS_FLOATING ? styles.floatingContainer : undefined}
    >
      <View
        style={[styles.bar, IS_FLOATING && styles.floatingBar, { backgroundColor: background }]}
        onLayout={handleLayout}
      >
        <View style={styles.spacer} />
        <DoneButton />
      </View>
    </KeyboardStickyView>
  );
};

const styles = StyleSheet.create({
  floatingContainer: {
    marginLeft: 16,
    marginRight: 16,
  },
  bar: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: KEYBOARD_BAR_HEIGHT,
    paddingVertical: 4,
  },
  floatingBar: {
    alignSelf: 'center',
    borderRadius: 20,
    overflow: 'hidden',
  },
  // No surface of its own: it is the host's own bottom row, and a second
  // background here is exactly what would make it read as detached again.
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: KEYBOARD_BAR_HEIGHT,
  },
  spacer: {
    flex: 1,
  },
  doneButtonContainer: {
    marginLeft: 8,
    marginRight: 16,
  },
  doneButton: {
    minWidth: 48,
    height: BUTTON_HEIGHT,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
});

export default KeyboardBar;
