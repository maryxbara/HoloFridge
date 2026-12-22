/**
 * Keeps a Holo bubble's anchor on screen (4 Dec 2026, Mariia).
 *
 * The header Holo opens his bubble by itself a moment after a page appears. If
 * the page was already scrolled, the spot measured for him sits above (or
 * below) the screen and the bubble hung off-screen behind the frosted backdrop:
 * a blurred page with no message. An anchor out of sight is pinned just under
 * the status bar, so Holo and his line are always in view.
 */
import { createContext, useContext } from 'react';
import { useWindowDimensions, type LayoutRectangle } from 'react-native';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

// A test that mocks safe-area-context without the context still renders.
const NO_INSETS = createContext<EdgeInsets | null>(null);

/** Room the bubble needs under its Holo before an anchor counts as "too low". */
const ROOM_BELOW = 160;
const PIN_GAP = 8;

export function pinAnchorOnScreen(anchor: LayoutRectangle | null, screenH: number, insetTop: number, insetBottom: number): LayoutRectangle | null {
  if (!anchor) return anchor;
  const aboveScreen = anchor.y + anchor.height / 2 < insetTop;
  const belowScreen = anchor.y > screenH - insetBottom - ROOM_BELOW;
  return aboveScreen || belowScreen ? { ...anchor, y: insetTop + PIN_GAP } : anchor;
}

export function useOnScreenAnchor(anchor: LayoutRectangle | null): LayoutRectangle | null {
  const { height } = useWindowDimensions();
  // The context, not the hook: tests and previews render bubbles without a provider.
  const insets = useContext(SafeAreaInsetsContext ?? NO_INSETS);
  return pinAnchorOnScreen(anchor, height, insets?.top ?? 0, insets?.bottom ?? 0);
}
