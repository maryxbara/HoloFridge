# Assets Directory

This directory contains static assets for the Holo Fridge app.

## Required Assets

### Logo
- **File**: `logo.png`
- **Size**: 1024x1024px recommended
- **Format**: PNG with transparency
- **Usage**: App icon, splash screen, branding

### 3D Holo Model
- **File**: `3d/holo.glb`
- **Format**: GLB (binary glTF)
- **Compression**: Draco recommended
- **Size**: < 10MB
- **Polycount**: ≤ 30k triangles
- **Animations Required**:
  - Idle breathing (4-6s loop)
  - Talking (triggered during TTS playback)
- **Usage**: 3D avatar in Holo Assistant screen

## Placeholder Behavior

If assets are missing:
- Logo: App will use emoji (🌿) as placeholder
- Holo Model: App will show static illustration with fallback message

## Adding Assets

1. Place `logo.png` in this directory
2. Create `3d/` subdirectory
3. Place `holo.glb` in `3d/` directory
4. Restart Expo development server

## Asset Optimization

- **Images**: Use PNG for logos, optimize with tools like ImageOptim
- **3D Models**: Use Blender or glTF tools to optimize and compress
- **Fonts**: Custom fonts can be added to `fonts/` directory (Inter is default)

