/** Android keeps Save: add-only request, then the write. */
const mockRequest = jest.fn(async (_writeOnly?: boolean) => ({ granted: true }));
const mockSave = jest.fn(async (_uri: string) => undefined);
jest.mock('expo-media-library/legacy', () => ({
  requestPermissionsAsync: (writeOnly?: boolean) => mockRequest(writeOnly),
  saveToLibraryAsync: (uri: string) => mockSave(uri),
}));

import { Platform } from 'react-native';
import { saveStoryFile } from '@/analytics/share/exportStory';

describe('saveStoryFile on Android', () => {
  beforeEach(() => {
    mockRequest.mockClear();
    mockSave.mockClear();
  });

  it('runs under the Android preset', () => {
    expect(Platform.OS).toBe('android');
  });

  it('asks for add-only access and saves', async () => {
    await expect(saveStoryFile('file:///tmp/story.png')).resolves.toBe('saved');
    expect(mockRequest).toHaveBeenCalledWith(true);
    expect(mockSave).toHaveBeenCalledWith('file:///tmp/story.png');
  });

  it('answers denied and writes nothing when access is refused', async () => {
    mockRequest.mockResolvedValueOnce({ granted: false });
    await expect(saveStoryFile('file:///tmp/story.png')).resolves.toBe('denied');
    expect(mockSave).not.toHaveBeenCalled();
  });
});
