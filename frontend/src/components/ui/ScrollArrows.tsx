/**
 * ScrollArrows — app-wide floating scroll-to-top / scroll-to-bottom chevrons.
 *
 * Thin wrapper around `ChatScrollButtons` (the Holo chat implementation) that
 * fills in the theme and safe-area values every screen would otherwise repeat,
 * so the arrows render identically wherever they're used. Pair it with
 * `useScrollArrows` for the visibility logic.
 */

import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatScrollButtons } from '@/components/holo/ChatScrollButtons';
import { useTheme } from '@/hooks/useTheme';

interface ScrollArrowsProps {
  visibleUp: boolean;
  visibleDown: boolean;
  onUp: () => void;
  onDown: () => void;
  /**
   * Distance above the bottom safe-area inset. Defaults to the chat's spacing so
   * the arrows sit in the same place everywhere; raise it on screens with a
   * taller bottom bar.
   */
  bottomOffset?: number;
}

export const ScrollArrows: React.FC<ScrollArrowsProps> = ({
  visibleUp,
  visibleDown,
  onUp,
  onDown,
  bottomOffset = 96,
}) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <ChatScrollButtons
      visibleUp={visibleUp}
      visibleDown={visibleDown}
      onUp={onUp}
      onDown={onDown}
      isLight={colors.scheme === 'light'}
      accentColor={colors.deepTurquoise}
      bottomOffset={insets.bottom + bottomOffset}
    />
  );
};

export default ScrollArrows;
