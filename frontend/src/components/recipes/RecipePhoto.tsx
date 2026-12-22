/**
 * A recipe photo that never stays grey (24 Nov 2026, Mariia: Christmas photos
 * didn't show). It asks for the pre-generated CDN variant first; a photo added
 * after the variant backfill has none yet, so on error it falls back to the
 * original file, and with no URL at all a calm ivory placeholder — never Holo
 * art (25 Nov 2026, Mariia: recipes only show real generated photos).
 */
import React, { useEffect, useState } from 'react';
import { Image, type ImageStyle } from 'expo-image';
import type { StyleProp } from 'react-native';
import { getFullImageUrl, resolveImageUrl } from '@/services/api';
import { View } from 'react-native';
import { NoPhoto } from './NoPhoto';

export function RecipePhoto({ id, url, width = 600, style }: { id: string; url: string | null | undefined; width?: number; style?: StyleProp<ImageStyle> }) {
  const [step, setStep] = useState<0 | 1 | 2>(url ? 0 : 2);
  useEffect(() => setStep(url ? 0 : 2), [url]);
  if (step === 2) return <View style={[style as any, { overflow: 'hidden' }]}><NoPhoto /></View>;
  const source = step === 0 ? { uri: getFullImageUrl(url, width) } : { uri: resolveImageUrl(url) };
  return (
    <Image
      source={source}
      style={style}
      contentFit="cover"
      transition={200}
      cachePolicy="memory-disk"
      recyclingKey={`${id}-${step}`}
      onError={() => setStep((s) => (s < 2 ? ((s + 1) as 1 | 2) : s))}
      accessibilityIgnoresInvertColors
    />
  );
}
