/**
 * Logo Component
 * Displays the Holo Fridge logo
 */

import React from 'react';
import { Image, StyleSheet, View, Text, ImageSourcePropType, Platform } from 'react-native';
import { useTheme } from '@/hooks/useTheme';

interface LogoProps {
  size?: 'small' | 'medium' | 'large';
  variant?: 'default' | 'text';
  style?: any;
}

// Import logo image
const logoImageSource: ImageSourcePropType = require('@/assets/images/IMG_3197.png');

export const Logo: React.FC<LogoProps> = React.memo(({ size = 'medium', variant = 'default', style }) => {
  const theme = useTheme();
  const colors = theme.colors;

  const sizeStyles = {
    small: { width: 65, height: 65, borderRadius: 32.5 },
    medium: { width: 100, height: 100, borderRadius: 50 },
    large: { width: 140, height: 140, borderRadius: 70 },
  };

  const textSizeStyles = {
    small: { fontSize: 20, emojiSize: 18 },
    medium: { fontSize: 32, emojiSize: 28 },
    large: { fontSize: 80, emojiSize: 68 },
  };

  // Use image if available and variant is default
  if (logoImageSource && variant === 'default') {
    // Web-specific styles for better image quality
    const webImageStyle = Platform.OS === 'web' ? {
      // @ts-ignore - web-specific CSS properties for high quality image rendering
      imageRendering: 'auto' as any,
      WebkitImageRendering: 'auto' as any,
      // Enable hardware acceleration for smoother rendering
      willChange: 'transform' as any,
      // Crop image to align with buttons below
      objectFit: 'cover' as any,
      objectPosition: 'center center' as any,
      // Prevent blur on scaling
      backfaceVisibility: 'hidden' as any,
      WebkitBackfaceVisibility: 'hidden' as any,
      transform: 'translateZ(0)' as any,
      // Better quality settings
      // @ts-ignore
      imageSmoothingEnabled: true,
      // @ts-ignore
      imageSmoothingQuality: 'high',
    } : {};

    return (
      <View style={[styles.imageContainer, sizeStyles[size], style]}>
        <Image
          source={logoImageSource}
          style={[sizeStyles[size], styles.image, webImageStyle] as any}
          resizeMode="cover"
          // @ts-ignore - React Native Image props
          defaultSource={logoImageSource}
          // Ensure high quality rendering
          fadeDuration={0}
        />
      </View>
    );
  }

  // Text fallback - displays "HOLO" with fridge emoji
  const textSize = textSizeStyles[size];
  return (
    <View style={[styles.textContainer, style]}>
      <View style={styles.textLogo}>
        <Text style={[styles.textH, { color: colors.deepTurquoise, fontSize: textSize.fontSize }]}>
          H
        </Text>
        <Text style={[styles.textO, { color: colors.mintTeal, fontSize: textSize.fontSize }]}>
          O
        </Text>
        <Text style={[styles.fridgeEmoji, { fontSize: textSize.emojiSize }]}>🧊</Text>
        <Text style={[styles.textO, { color: colors.mintTeal, fontSize: textSize.fontSize }]}>
          O
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  imageContainer: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderRadius: 50, // Circular shape
    // Ensure crisp rendering
    ...Platform.select({
      ios: {
        // Enable layer rendering for better quality on iOS
      },
      android: {
        // Enable hardware acceleration
        elevation: 0,
      },
      web: {
        // @ts-ignore - web-specific CSS for high quality rendering
        imageRendering: 'auto',
        WebkitImageRendering: 'auto',
        willChange: 'transform',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transform: 'translateZ(0)',
        // Better quality settings
        // @ts-ignore
        imageSmoothingEnabled: true,
        // @ts-ignore
        imageSmoothingQuality: 'high',
      },
    }),
  },
  image: {
    resizeMode: 'cover',
    width: '100%',
    height: '100%',
    borderRadius: 50, // Circular shape
    // Ensure high quality rendering
    ...Platform.select({
      web: {
        // @ts-ignore - web-specific CSS for high quality rendering
        objectFit: 'cover',
        objectPosition: 'center center',
        borderRadius: '50%', // Perfect circle on web
        imageRendering: 'auto',
        WebkitImageRendering: 'auto',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transform: 'translateZ(0)',
        // Better quality settings
        // @ts-ignore
        imageSmoothingEnabled: true,
        // @ts-ignore
        imageSmoothingQuality: 'high',
      },
      ios: {
        // iOS specific optimizations
      },
      android: {
        // Android specific optimizations
      },
    }),
  } as any,
  textContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textLogo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textH: {
    fontWeight: '700',
    letterSpacing: -1,
  },
  textO: {
    fontWeight: '700',
    letterSpacing: -1,
  },
  fridgeEmoji: {
    marginHorizontal: 2,
  },
});

