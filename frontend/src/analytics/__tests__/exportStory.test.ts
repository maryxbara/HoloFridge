/**
 * iOS: Save never touches the photo library in 1.1.x. Build 135 shipped
 * without NSPhotoLibraryUsageDescription and any PhotoKit authorization
 * request without its key aborts the app (HOLO-FRONTEND-G).
 */
const mockRequest = jest.fn(async () => ({ granted: true }));
const mockSave = jest.fn(async () => undefined);
jest.mock('expo-media-library/legacy', () => ({
  requestPermissionsAsync: (...a: unknown[]) => mockRequest(...(a as [])),
  saveToLibraryAsync: (...a: unknown[]) => mockSave(...(a as [])),
}));

import { Platform } from 'react-native';
import { saveStoryFile } from '@/analytics/share/exportStory';

describe('saveStoryFile on iOS', () => {
  it('runs under the iOS preset', () => {
    expect(Platform.OS).toBe('ios');
  });

  it('answers unavailable without asking for or writing to the photo library', async () => {
    await expect(saveStoryFile('file:///tmp/story.png')).resolves.toBe('unavailable');
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
