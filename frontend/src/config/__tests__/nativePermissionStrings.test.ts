/**
 * Every iOS usage description the linked modules need is in the built
 * Info.plist and in every native locale. A missing key is not a review note:
 * iOS aborts the app the first time the API is asked for (HOLO-FRONTEND-G,
 * NSPhotoLibraryUsageDescription in 1.1.1).
 */
import fs from 'fs';
import path from 'path';
import appConfig from '../../../app.config';

const ROOT = path.join(__dirname, '../../..');

const USAGE_KEYS = [
  'NSPhotoLibraryUsageDescription',
  'NSPhotoLibraryAddUsageDescription',
  'NSCameraUsageDescription',
  'NSMicrophoneUsageDescription',
  'NSUserTrackingUsageDescription',
  'NSHealthShareUsageDescription',
  'NSHealthUpdateUsageDescription',
] as const;

type PluginEntry = string | [string, Record<string, unknown>];

const config = appConfig();
const plugins = (config.plugins ?? []) as PluginEntry[];

function pluginOptions(name: string): Record<string, unknown> {
  const entry = plugins.find((p) => (Array.isArray(p) ? p[0] : p) === name);
  if (!entry) throw new Error(`plugin ${name} is not configured`);
  return Array.isArray(entry) ? entry[1] : {};
}

/** The base (English) string each key ends up with after prebuild. */
function baseStrings(): Record<(typeof USAGE_KEYS)[number], unknown> {
  const plist = config.ios?.infoPlist ?? {};
  const media = pluginOptions('expo-media-library');
  const health = pluginOptions('@kingstinct/react-native-healthkit');
  return {
    NSPhotoLibraryUsageDescription: plist.NSPhotoLibraryUsageDescription,
    NSPhotoLibraryAddUsageDescription: media.savePhotosPermission,
    NSCameraUsageDescription: plist.NSCameraUsageDescription,
    NSMicrophoneUsageDescription: plist.NSMicrophoneUsageDescription,
    NSUserTrackingUsageDescription: pluginOptions('expo-tracking-transparency').userTrackingPermission,
    NSHealthShareUsageDescription: health.NSHealthShareUsageDescription,
    NSHealthUpdateUsageDescription: health.NSHealthUpdateUsageDescription,
  };
}

function locale(code: string): Record<string, string> {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'native-locales', `${code}.json`), 'utf8')).ios;
}

const codes = Object.keys(config.locales ?? {});

describe('iOS usage descriptions', () => {
  it('declares all 15 native locales', () => {
    expect(codes).toHaveLength(15);
  });

  it('no plugin deletes the photo-library read key', () => {
    expect(pluginOptions('expo-image-picker').photosPermission).toBe(config.ios?.infoPlist?.NSPhotoLibraryUsageDescription);
    expect(pluginOptions('expo-media-library').photosPermission).toBe(config.ios?.infoPlist?.NSPhotoLibraryUsageDescription);
  });

  it('every key has a base string', () => {
    const base = baseStrings();
    for (const key of USAGE_KEYS) {
      expect([key, typeof base[key]]).toEqual([key, 'string']);
      expect((base[key] as string).length).toBeGreaterThan(0);
    }
  });

  it('the English locale repeats the base strings word for word', () => {
    const base = baseStrings();
    const en = locale('en');
    for (const key of USAGE_KEYS) expect([key, en[key]]).toEqual([key, base[key]]);
  });

  it.each(codes)('%s carries every key, in Holo voice', (code) => {
    const strings = locale(code);
    for (const key of USAGE_KEYS) {
      expect([key, typeof strings[key]]).toEqual([key, 'string']);
      expect(strings[key].trim().length).toBeGreaterThan(0);
      expect(strings[key]).not.toContain('!');
    }
  });
});
