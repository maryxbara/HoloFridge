/**
 * 1.1.1 (build 135) ships without NSPhotoLibraryUsageDescription. On iOS a
 * PhotoKit authorization request without its key aborts the app
 * (HOLO-FRONTEND-G), so gallery paths use only launchImageLibraryAsync, which
 * opens the out-of-process system picker and asks nothing.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '../../..');
const PHOTO_LIBRARY_ACCESS = /requestMediaLibraryPermissionsAsync|getMediaLibraryPermissionsAsync|useMediaLibraryPermissions|expo-media-library/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sourceFiles(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe('photo library on iOS', () => {
  it('only the avatar picker and the story save reach photo-library permissions', () => {
    const hits = sourceFiles(SRC)
      .filter((f) => PHOTO_LIBRARY_ACCESS.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f).split(path.sep).join('/'))
      .sort();
    expect(hits).toEqual(['analytics/share/exportStory.ts', 'screens/profile/ProfileScreen.tsx']);
  });

  it('the avatar picker asks for library access only off iOS', () => {
    const src = fs.readFileSync(path.join(SRC, 'screens/profile/ProfileScreen.tsx'), 'utf8');
    const calls = src.split('requestMediaLibraryPermissionsAsync').length - 1;
    expect(calls).toBe(1);
    expect(src).toMatch(/if \(Platform\.OS !== 'ios'\) \{\s*const \{ status \} = await ImagePicker\.requestMediaLibraryPermissionsAsync\(\);/);
  });

  it('the story save returns before loading expo-media-library on iOS', () => {
    const src = fs.readFileSync(path.join(SRC, 'analytics/share/exportStory.ts'), 'utf8');
    const guard = src.indexOf("if (Platform.OS === 'ios') return 'unavailable';");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(src.indexOf("require('expo-media-library/legacy')"));
  });
});
