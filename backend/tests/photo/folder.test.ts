import { removeUserPhotoFolder, MEAL_PHOTO_BUCKET } from '../../src/photo/folder';

function storage(pages: string[][], failRemove = false) {
  const removed: string[][] = [];
  let call = 0;
  const buckets: string[] = [];
  const db = {
    storage: {
      from: (b: string) => {
        buckets.push(b);
        return {
          list: async () => ({ data: (pages[call++] ?? []).map((name) => ({ name })), error: null }),
          remove: async (paths: string[]) => { removed.push(paths); return { error: failRemove ? { message: 'x' } : null }; },
        };
      },
    },
  };
  return { db, removed, buckets };
}

describe('removeUserPhotoFolder', () => {
  it('removes every object under {userId}/ in the meal-photos bucket', async () => {
    const { db, removed, buckets } = storage([['a.jpg', 'b.jpg']]);
    expect(await removeUserPhotoFolder(db, 'u1')).toEqual({ removed: 2, failed: false });
    expect(removed).toEqual([['u1/a.jpg', 'u1/b.jpg']]);
    expect(buckets[0]).toBe(MEAL_PHOTO_BUCKET);
  });
  it('an empty folder is a no-op; a refused remove is reported, not thrown', async () => {
    expect(await removeUserPhotoFolder(storage([[]]).db, 'u1')).toEqual({ removed: 0, failed: false });
    expect(await removeUserPhotoFolder(storage([['a.jpg']], true).db, 'u1')).toEqual({ removed: 0, failed: true });
  });
});
