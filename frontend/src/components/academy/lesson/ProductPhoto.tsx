/**
 * 25 Nov 2026 (Mariia: "in Challenge lessons, photos when it's about a product"):
 * a real photo of the product a question is about, from the public
 * academy-media bucket at products/<product_key>.jpg. No file means no photo:
 * the first load error hides it, so a product we have not shot yet looks as before.
 * 3 Dec 2026: the server only sends photo_key for photos that exist, and a
 * failed load keeps the quiet frame instead of collapsing (no jumping cards).
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';

export const productPhotoUrl = (productKey: string, base = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? ''): string | null =>
  base && productKey ? `${base.replace(/\/+$/, '')}/storage/v1/object/public/academy-media/products/${encodeURIComponent(productKey)}.jpg` : null;

export const ProductPhoto: React.FC<{ productKey: string; height?: number; testID?: string }> = ({ productKey, height = 168, testID = 'academy-product-photo' }) => {
  const { colors } = useTheme();
  const uri = productPhotoUrl(productKey);
  const [failed, setFailed] = useState(false);
  if (!uri) return null;
  return (
    <View style={[styles.frame, { height, borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID={testID}>
      {failed ? null : <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={220} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden', marginTop: spacing.base },
});
