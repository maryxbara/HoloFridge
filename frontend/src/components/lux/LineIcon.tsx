/**
 * Holo's thin line icons (17 Nov 2026, the polish pass): one 24-unit grid,
 * 1.6 stroke, round caps. The same paths as the mockups, so the tab bar,
 * headers and rows draw exactly what the canvas shows.
 */

import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type LineIconName =
  | 'home'
  | 'recipes'
  | 'shop'
  | 'profile'
  | 'plus'
  | 'chev'
  | 'back'
  | 'close'
  | 'search'
  | 'sliders'
  | 'mic'
  | 'check'
  | 'flame'
  | 'compose'
  | 'clock'
  | 'bell'
  | 'bellOff'
  | 'camera'
  | 'scan'
  | 'pen'
  | 'cart'
  | 'chat'
  | 'leaf'
  | 'globe'
  | 'lock'
  | 'shield'
  | 'users'
  | 'star'
  | 'sun'
  | 'info'
  | 'trash'
  | 'restore'
  | 'box'
  | 'timer'
  | 'heart'
  | 'cal'
  | 'bolt'
  | 'dumbbell'
  | 'swap'
  | 'wifi'
  | 'gift'
  | 'arrow'
  | 'more'
  | 'drag'
  | 'play'
  | 'pause'
  /** Academy answers and the challenge path (7 Dec 2026): food, kitchen, money and body. */
  | 'fridge'
  | 'shelfTop'
  | 'shelfMid'
  | 'shelfBottom'
  | 'fridgeDoor'
  | 'freezer'
  | 'counter'
  | 'pantry'
  | 'thermo'
  | 'egg'
  | 'milk'
  | 'cheese'
  | 'meat'
  | 'fish'
  | 'veg'
  | 'fruit'
  | 'bread'
  | 'water'
  | 'coffee'
  | 'protein'
  | 'carbs'
  | 'fat'
  | 'fibre'
  | 'sugar'
  | 'salt'
  | 'pan'
  | 'pot'
  | 'oven'
  | 'knife'
  | 'board'
  | 'bowl'
  | 'jar'
  | 'scale'
  | 'basket'
  | 'receipt'
  | 'euro'
  | 'tag'
  | 'list'
  | 'run'
  | 'sleep';

const P = (d: string) => <Path d={d} />;

const SHAPES: Record<LineIconName, React.ReactNode> = {
  home: P('M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z'),
  recipes: P('M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2.2 1.2-3 4-3 7 0 1.5.8 2.5 3 2.5'),
  shop: (
    <>
      {P('M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z')}
      {P('M9 8V6.5a3 3 0 0 1 6 0V8')}
    </>
  ),
  profile: (
    <>
      <Circle cx="12" cy="8.5" r="3.6" />
      {P('M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2')}
    </>
  ),
  plus: P('M12 5v14M5 12h14'),
  chev: P('M9 6l6 6-6 6'),
  back: P('M15 18l-6-6 6-6'),
  close: P('M6 6l12 12M18 6 6 18'),
  search: (
    <>
      <Circle cx="11" cy="11" r="6.5" />
      {P('M20 20l-4.2-4.2')}
    </>
  ),
  sliders: (
    <>
      {P('M4 7h10M18 7h2M4 17h4M12 17h8')}
      <Circle cx="16" cy="7" r="2" />
      <Circle cx="10" cy="17" r="2" />
    </>
  ),
  mic: (
    <>
      <Rect x="9" y="3" width="6" height="11" rx="3" />
      {P('M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21')}
    </>
  ),
  check: P('M5 12.5l4.2 4.2L19 7'),
  flame: P('M12 21c3.6 0 6-2.4 6-5.8 0-3.8-3.2-5.6-4.4-9.2-2 1.6-2.4 3.8-2.2 5.4-1.2-.6-2-1.8-2.2-3C7.6 10 6 12.4 6 15.2 6 18.6 8.4 21 12 21z'),
  compose: P('M4 20h4l10.5-10.5a2.1 2.1 0 0 0-4-4L4 16z'),
  pen: P('M4 20h4l10.5-10.5a2.1 2.1 0 0 0-4-4L4 16z'),
  clock: (
    <>
      <Circle cx="12" cy="12" r="8" />
      {P('M12 8v4.5l3 1.8')}
    </>
  ),
  bell: (
    <>
      {P('M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z')}
      {P('M10 20a2 2 0 0 0 4 0')}
    </>
  ),
  // 4 Dec 2026: the muted cooking-timer chime.
  bellOff: (
    <>
      {P('M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z')}
      {P('M10 20a2 2 0 0 0 4 0')}
      {P('M4 4l16 16')}
    </>
  ),
  camera: (
    <>
      {P('M4 8h3l2-2.5h6L17 8h3v11H4z')}
      <Circle cx="12" cy="13" r="3.6" />
    </>
  ),
  scan: P('M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 12h10'),
  cart: (
    <>
      {P('M3 4h2l2.2 11h11l2-8H6.4')}
      <Circle cx="9" cy="19.5" r="1.3" />
      <Circle cx="17" cy="19.5" r="1.3" />
    </>
  ),
  chat: P('M5 18.5V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8.5z'),
  leaf: P('M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7'),
  globe: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      {P('M3.5 12h17M12 3.5c2.6 3 2.6 14 0 17M12 3.5c-2.6 3-2.6 14 0 17')}
    </>
  ),
  lock: (
    <>
      <Rect x="5" y="11" width="14" height="9" rx="2" />
      {P('M8 11V8a4 4 0 0 1 8 0v3')}
    </>
  ),
  shield: P('M12 3.5l7 3v5.5c0 4.2-3 7.4-7 8.5-4-1.1-7-4.3-7-8.5V6.5z'),
  users: (
    <>
      <Circle cx="9" cy="9" r="3.2" />
      {P('M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6')}
      <Circle cx="17" cy="9.5" r="2.5" />
      {P('M16 14.6c2.2 0 4 1.3 4.5 4')}
    </>
  ),
  star: P('M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z'),
  sun: (
    <>
      <Circle cx="12" cy="12" r="3.8" />
      {P('M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4')}
    </>
  ),
  info: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      {P('M12 11v5M12 8h.01')}
    </>
  ),
  trash: P('M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13'),
  restore: P('M4 12a8 8 0 1 0 2.4-5.7L4 8.6M4 4v4.6h4.6'),
  box: (
    <>
      {P('M4 8l8-4 8 4v8l-8 4-8-4z')}
      {P('M4 8l8 4 8-4M12 12v8')}
    </>
  ),
  timer: (
    <>
      <Circle cx="12" cy="13" r="7.5" />
      {P('M12 9v4l2.5 1.5M10 3h4')}
    </>
  ),
  heart: P('M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z'),
  cal: (
    <>
      <Rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      {P('M4 10h16M8.5 3.5v4M15.5 3.5v4')}
    </>
  ),
  bolt: P('M13 3 5 13.5h6L10 21l8-10.5h-6z'),
  dumbbell: P('M6.5 8v8M17.5 8v8M4 10v4M20 10v4M6.5 12h11'),
  swap: P('M7 7h12l-3-3M17 17H5l3 3'),
  wifi: P('M3 9.5a14 14 0 0 1 18 0M6 13a9.5 9.5 0 0 1 12 0M9 16.4a5 5 0 0 1 6 0M12 19.5h.01'),
  gift: (
    <>
      <Rect x="4" y="9" width="16" height="11" rx="1.5" />
      {P('M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zm0 0c2-4 6-4 6-1.5S14 9 12 9z')}
    </>
  ),
  arrow: P('M5 12h14M13 6l6 6-6 6'),
  more: (
    <>
      <Circle cx="5" cy="12" r="1" />
      <Circle cx="12" cy="12" r="1" />
      <Circle cx="19" cy="12" r="1" />
    </>
  ),
  drag: P('M4 8h16M4 12h16M4 16h16'),
  play: P('M8 5v14l11-7z'),
  pause: P('M8 5v14M16 5v14'),
  fridge: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="2" />
      {P('M6 10h12M9 6.5v1.5M9 13v2.5')}
    </>
  ),
  shelfTop: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="2" />
      {P('M6 9h12M6 15h12M10 6.2h4')}
    </>
  ),
  shelfMid: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="2" />
      {P('M6 9h12M6 15h12M10 12.2h4')}
    </>
  ),
  shelfBottom: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="2" />
      {P('M6 9h12M6 15h12M10 18.2h4')}
    </>
  ),
  fridgeDoor: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="2" />
      {P('M10 3v18M12.5 8h3M12.5 12.5h3M12.5 17h3')}
    </>
  ),
  freezer: P('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5'),
  counter: P('M3 11h18M5 11v9h14v-9M9 11V7.5h6V11'),
  pantry: (
    <>
      <Rect x="5" y="3" width="14" height="18" rx="1.5" />
      {P('M5 9h14M5 15h14')}
      <Rect x="8" y="5.5" width="3" height="3.5" rx="0.6" />
      <Rect x="13" y="11.5" width="3" height="3.5" rx="0.6" />
    </>
  ),
  thermo: P('M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0zM12 9v6.5'),
  egg: P('M12 3.5c3.3 0 6 5 6 9.5a6 6 0 0 1-12 0c0-4.5 2.7-9.5 6-9.5z'),
  milk: P('M8 8l2-4h4l2 4v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1zM8 8h8M8 13h8'),
  cheese: P('M3 15 15 7l6 4v8H3zM3 15h18M8 17.5h.01M15 13h.01'),
  meat: (
    <>
      {P('M5 9c2-4 8-5 12-3s3 7 0 10-8 4-11 1-2-5-1-8z')}
      <Circle cx="14" cy="10.5" r="1.6" />
    </>
  ),
  fish: P('M3 12c3-4.5 9-6 14-2l4-3v10l-4-3c-5 4-11 2.5-14-2zM8 11.5h.01'),
  veg: P('M5 19c2.5-1 9-6 11-10l-2.5-2.5C9.5 8.5 4.5 15 3.5 17.5zM14 7l2-4M15.5 8.5l4-2M16 6l3-3'),
  fruit: P('M12 7.5c-2-1.5-6-1-6 4 0 4 2.5 8.5 4.5 8.5 1 0 1-.5 1.5-.5s.5.5 1.5.5c2 0 4.5-4.5 4.5-8.5 0-5-4-5.5-6-4zM12 7.5c0-2 1-3.5 3-4'),
  bread: P('M5 11a4 4 0 0 1 2-7.5h10A4 4 0 0 1 19 11v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z'),
  water: P('M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'),
  coffee: P('M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5v2M11 3.5v2M14 3.5v2'),
  protein: P('M8 7h8l-1 13a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM9 7V4.5h6V7M8.5 11h7'),
  carbs: P('M12 21V9M12 9c-2-1-2.5-3-2-5 2 .5 2.5 2.5 2 5zm0 0c2-1 2.5-3 2-5-2 .5-2.5 2.5-2 5zM12 14c-2.5-.5-4-2-4-4 2.5 0 4 1.5 4 4zm0 0c2.5-.5 4-2 4-4-2.5 0-4 1.5-4 4zM12 19c-2.5-.5-4-2-4-4 2.5 0 4 1.5 4 4zm0 0c2.5-.5 4-2 4-4-2.5 0-4 1.5-4 4z'),
  fat: P('M10 3h4v3l2 3v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3zM8 13h8'),
  fibre: P('M12 21V10M12 10c0-3.5 2-6 6-6.5-.3 4-2.6 6.5-6 6.5zM12 15c0-3-2-5.5-6-6 .3 4 2.6 6 6 6z'),
  sugar: P('M12 3.5 19.5 7.5v9L12 20.5 4.5 16.5v-9zM4.5 7.5 12 11.5l7.5-4M12 11.5v9'),
  salt: P('M8 10a4 4 0 0 1 8 0v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1zM8 12.5h8M10.5 7.5h.01M13.5 7.5h.01M12 5.8h.01'),
  pan: (
    <>
      <Circle cx="10" cy="13" r="6" />
      {P('M16 13h5.5')}
    </>
  ),
  pot: P('M4 10h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM2.5 10H4M20 10h1.5M9 10V8.5a3 3 0 0 1 6 0V10'),
  oven: (
    <>
      <Rect x="4" y="3" width="16" height="18" rx="2" />
      {P('M4 8h16M7.5 5.5h.01M10.5 5.5h.01')}
      <Rect x="7" y="11" width="10" height="7" rx="1" />
    </>
  ),
  knife: P('M14 10 20.5 3.5c.5 3-1 7-4.5 9zM14 10 4 20'),
  board: (
    <>
      <Rect x="3" y="6" width="14" height="14" rx="2.5" />
      {P('M17 11h2.5a1.5 1.5 0 0 1 0 3H17')}
    </>
  ),
  bowl: P('M3.5 11h17a8.5 8.5 0 0 1-17 0zM9 20h6'),
  jar: (
    <>
      <Rect x="6" y="7" width="12" height="14" rx="2.5" />
      {P('M7.5 3.5h9v3.5h-9zM6 12h12')}
    </>
  ),
  scale: (
    <>
      <Rect x="4" y="6" width="16" height="14" rx="3" />
      {P('M9 11a3 3 0 0 1 6 0M12 11l1.5-1.5M8 3.5h8')}
    </>
  ),
  basket: P('M3.5 10h17l-1.8 9a1.5 1.5 0 0 1-1.5 1.2H6.8A1.5 1.5 0 0 1 5.3 19zM8 10l3-6M16 10l-3-6M9 14v3M12 14v3M15 14v3'),
  receipt: P('M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3'),
  euro: P('M17 6.5A6.5 6.5 0 1 0 17 17.5M4.5 10.5h8M4.5 13.5h8'),
  tag: P('M3.5 12.5V4.5a1 1 0 0 1 1-1h8L21 12l-8.5 8.5zM8 8h.01'),
  list: P('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'),
  run: (
    <>
      <Circle cx="15" cy="4.5" r="1.5" />
      {P('M13.5 8 10 14l4 3-1 4.5M10 14l-4 1M12.5 9 8.5 10 7 13M13.5 8l2.5 3.5 3 .5')}
    </>
  ),
  sleep: P('M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'),
};

export function LineIcon({ name, size = 22, color = '#F4F2EC', strokeWidth = 1.6 }: { name: LineIconName; size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {SHAPES[name]}
    </Svg>
  );
}
