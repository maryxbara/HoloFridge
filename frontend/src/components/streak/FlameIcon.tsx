/**
 * The streak flame (Mariia, 9 Oct, option C of `docs/mockups/streak-flame-lux.png`):
 * an outlined flame with a gradient stroke and a solid gradient core. On a
 * solid flame fill it is drawn in one colour (`ink`).
 */

import React, { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useFlameColors } from '@/streak/palette';

const OUTLINE =
  'M12 2C12.6 5.2 15.6 7 17.4 9.8C19 12.3 19.4 15.4 18 18C16.7 20.5 14.4 22 12 22C9.6 22 7.3 20.5 6.1 18.2C4.8 15.6 5.3 12.6 7 10.4C7.6 12 8.6 13 9.8 13.4C9.2 9.6 10.4 5.4 12 2Z';
const CORE = 'M12 12C13.4 13.6 15 15.2 14.9 17.4C14.8 19.1 13.5 20.3 12 20.3C10.5 20.3 9.2 19.1 9.2 17.6C9.2 16.2 10.2 15.2 11 14.6C11.4 13.8 11.6 12.9 12 12Z';

export interface FlameIconProps {
  size: number;
  /** Single colour instead of the gradient, e.g. `ink` on a solid circle. */
  color?: string;
  testID?: string;
}

export const FlameIcon: React.FC<FlameIconProps> = ({ size, color, testID }) => {
  const flame = useFlameColors();
  const id = `flame${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // Small icons get a slightly heavier line so the outline stays readable.
  const stroke = size < 16 ? 2 : 1.6;
  const paint = color ?? `url(#${id})`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={testID}>
      {color ? null : (
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={flame.light} />
            <Stop offset="0.45" stopColor={flame.flame} />
            <Stop offset="1" stopColor={flame.deep} />
          </LinearGradient>
        </Defs>
      )}
      <Path d={OUTLINE} fill="none" stroke={paint} strokeWidth={stroke} strokeLinejoin="round" />
      <Path d={CORE} fill={paint} />
    </Svg>
  );
};
