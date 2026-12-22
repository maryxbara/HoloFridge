# Fonts Directory

## Current Font: Poppins

Poppins is one of the most popular and perfect-looking fonts for modern mobile apps. It's clean, friendly, and professional.

## Required Font Files

Place the following Poppins font files in this directory:

- `Poppins-Regular.ttf` (400 weight)
- `Poppins-Medium.ttf` (500 weight)
- `Poppins-SemiBold.ttf` (600 weight)
- `Poppins-Bold.ttf` (700 weight)

## Download Poppins Font

Download Poppins font from:
- **Google Fonts**: https://fonts.google.com/specimen/Poppins
- Direct download: https://fonts.google.com/download?family=Poppins

## Installation Steps

1. Download Poppins font family from Google Fonts
2. Extract the TTF files
3. Copy these 4 files to `frontend/assets/fonts/`:
   - `Poppins-Regular.ttf`
   - `Poppins-Medium.ttf`
   - `Poppins-SemiBold.ttf`
   - `Poppins-Bold.ttf`
4. Restart the Expo development server with `--clear` flag

## Why Poppins?

- **Most Popular**: Used by thousands of apps and websites
- **Perfect Look**: Clean, modern, and highly readable
- **Mobile Optimized**: Designed to look great on small screens
- **Professional**: Used by major brands and startups
- **Versatile**: Works perfectly for UI, headings, and body text

## Font Usage

Fonts are automatically loaded in `App.tsx` using `expo-font` and applied globally through the theme system in `src/theme/typography.ts`.

All text styles (h1, h2, body, caption, etc.) will automatically use the Poppins font family.
