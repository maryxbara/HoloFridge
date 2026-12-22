import { nextAisle, pickAisle, skipAisle } from '../inStore';

const aisles = [
  { key: 'fruit', remaining: 0 },
  { key: 'dairy', remaining: 3 },
  { key: 'meat', remaining: 2 },
  { key: 'bakery', remaining: 1 },
];

describe('pickAisle', () => {
  it('takes the first aisle with something left, in list order', () => {
    expect(pickAisle(aisles, [])).toBe('dairy');
  });

  it('passes over skipped aisles while others are open', () => {
    expect(pickAisle(aisles, ['dairy'])).toBe('meat');
  });

  it('comes back to skipped aisles in the order they were skipped', () => {
    expect(pickAisle(aisles, ['bakery', 'dairy', 'meat'])).toBe('bakery');
  });

  it('returns null when everything is picked', () => {
    expect(pickAisle(aisles.map((a) => ({ ...a, remaining: 0 })), [])).toBeNull();
  });
});

describe('skipAisle / nextAisle', () => {
  it('skipping moves the aisle to the back of the queue', () => {
    expect(skipAisle(['dairy', 'meat'], 'dairy')).toEqual(['meat', 'dairy']);
  });

  it('the next aisle never is the current one', () => {
    expect(nextAisle(aisles, [], 'dairy')).toBe('meat');
    expect(nextAisle(aisles, ['meat'], 'dairy')).toBe('bakery');
  });

  it('the last open aisle has no next', () => {
    const one = [{ key: 'dairy', remaining: 2 }, { key: 'meat', remaining: 0 }];
    expect(nextAisle(one, [], 'dairy')).toBeNull();
  });
});
