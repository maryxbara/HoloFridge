/**
 * HoloEmoji — drop-in replacement for native Unicode emoji text.
 *
 * Usage:
 *   Before: <Text style={{fontSize: 24}}>🍎</Text>
 *   After:  <HoloEmoji emoji="🍎" size={32} />
 *
 * Accepts either:
 *   - emoji: Unicode emoji string (e.g. "🍎")
 *   - name:  Product name keyword (e.g. "apple")
 *   - id:    Direct Holo emoji id (e.g. "emoji_0087")
 *
 * Renders a crisp PNG from our normalized asset set.
 */

import React, { memo } from 'react';
import { Text, type ImageStyle, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { EMOJI_ASSETS } from '@/lib/emoji/emojiAssets';
import { resolveHoloId } from '@/lib/emoji/holoEmojiMap';

// Generic box asset — only used as a last resort when there's no emoji to show.
const DEFAULT_HOLO_ID = 'emoji_0035';

export interface HoloEmojiProps {
  /** Unicode emoji character (e.g. "🍎") */
  emoji?: string;
  /** Product name keyword (e.g. "apple", "молоко") */
  name?: string;
  /** Direct Holo emoji id (e.g. "emoji_0087") */
  id?: string;
  /** Render size in dp (default 24) */
  size?: number;
  /** Optional extra style for the Image */
  style?: ImageStyle | ViewStyle;
}

export const HoloEmoji: React.FC<HoloEmojiProps> = memo(({
  emoji,
  name,
  id,
  size = 32,
  style,
}) => {
  let asset: any = null;
  let resolvedId: string | null = null;

  // Priority: direct id > shared resolver (Holo id > name keyword > unicode emoji).
  // Delegating to `resolveHoloId` keeps this render path identical to the
  // `resolveProductEmoji` single source of truth used for storage everywhere.
  if (id && EMOJI_ASSETS[id]) {
    asset = EMOJI_ASSETS[id];
    resolvedId = id;
  } else {
    const holoId = resolveHoloId(emoji, name);
    if (holoId && EMOJI_ASSETS[holoId]) {
      asset = EMOJI_ASSETS[holoId];
      resolvedId = holoId;
    }
  }

  // No Holo emoji for this product → show the real system emoji ("max similar"),
  // which is far more accurate than a generic placeholder box.
  if (!asset && emoji) {
    return (
      <Text style={[{ fontSize: size * 0.85, lineHeight: size, textAlign: 'center' }, style]}>
        {emoji}
      </Text>
    );
  }

  // Nothing at all to show → fall back to the generic Holo box.
  if (!asset) {
    asset = EMOJI_ASSETS[DEFAULT_HOLO_ID] || null;
    resolvedId = DEFAULT_HOLO_ID;
  }

  if (!asset) return null;

  return (
    <Image
      source={asset}
      style={[
        {
          width: size,
          height: size,
        },
        style as ImageStyle,
      ]}
      contentFit="contain"
      // Bundled PNGs: keep decoded bitmaps in memory so repeated renders in
      // long scrolling lists are instant instead of re-decoding each time.
      cachePolicy="memory-disk"
      recyclingKey={resolvedId ?? undefined}
    />
  );
});

HoloEmoji.displayName = 'HoloEmoji';

export default HoloEmoji;
