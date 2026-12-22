# 3D Holo Model

This directory should contain the Holo 3D avatar model.

## File Requirements

- **Filename**: `Holo.glb`
- **Format**: GLB (binary glTF)
- **Compression**: Draco compression ✅ (optimized)
- **Size**: ~13MB (optimized from 28MB, ~53.6% reduction)
- **Polycount**: ≤ 30k triangles

## Animation Requirements

The model should include two animations:

1. **Idle Breathing**
   - Duration: 4-6 seconds
   - Loop: Yes
   - Type: Subtle scale/pulse animation
   - Trigger: Default state when Holo is not speaking

2. **Talking**
   - Duration: Variable (matches TTS playback)
   - Loop: No
   - Type: Mouth movement, subtle body motion
   - Trigger: During text-to-speech playback

## Lighting Setup

The model should be optimized for:
- Cool turquoise rim light (#A6F5E8)
- Soft white frontal key light
- Minimal ambient fill

## Fallback

If the model is not available:
- Web (no WebGL): Shows static illustration with message
- Mobile (no model): Shows placeholder emoji (✨)

## Creating the Model

Recommended tools:
- Blender for modeling and animation
- glTF exporter for Blender
- Draco compression via gltf-pipeline

## Optimization

The model has been optimized with Draco compression. To re-optimize:

```bash
npm run optimize-model
```

Or manually:
```bash
npx gltf-pipeline -i src/assets/3d/Holo.glb -o src/assets/3d/Holo.glb -d \
  --draco.compressionLevel 10 \
  --draco.quantizePositionBits 14 \
  --draco.quantizeNormalBits 10 \
  --draco.quantizeTexcoordBits 12 \
  --draco.quantizeColorBits 8
```

**Note**: A backup of the original model is saved as `Holo.glb.backup` before optimization.

