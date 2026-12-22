import { tripSummary } from '../trip';

describe('trip summary (S4)', () => {
  it('never counts more bought than listed', () => {
    expect(tripSummary({ total: 5, bought: 7, notFound: 1, spentMinor: 1250, now: 1 })).toEqual({ total: 5, bought: 5, notFound: 1, spentMinor: 1250, at: 1 });
  });
});
