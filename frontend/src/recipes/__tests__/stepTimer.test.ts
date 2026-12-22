import { clock, stepSeconds } from '../stepTimer';

describe('stepSeconds', () => {
  it('reads minutes, hours and seconds, the upper end of a range', () => {
    expect(stepSeconds('Simmer for 20 minutes.')).toBe(1200);
    expect(stepSeconds('Add the stock a ladle at a time, stirring, for 16 to 18 minutes.')).toBe(1080);
    expect(stepSeconds('Sear them for 2–3 min a side.')).toBe(180);
    expect(stepSeconds('Bake at 200 °C for 1 hour.')).toBe(3600);
    expect(stepSeconds('Rest for 1½ hours.')).toBe(5400);
    expect(stepSeconds('Stir for 30 seconds.')).toBe(30);
  });
  it('reads Ukrainian, Russian, German, Polish and Lithuanian', () => {
    expect(stepSeconds('Варіть 20 хв.')).toBe(1200);
    expect(stepSeconds('Тушите 2 часа.')).toBe(7200);
    expect(stepSeconds('15 Minuten köcheln lassen.')).toBe(900);
    expect(stepSeconds('Gotuj 10 minut.')).toBe(600);
    expect(stepSeconds('Kepkite 25 minutes.')).toBe(1500);
  });
  it('has no timer without a time, and never reads temperatures or weights', () => {
    expect(stepSeconds('Season to taste.')).toBeNull();
    expect(stepSeconds('Bake at 200 °C.')).toBeNull();
    expect(stepSeconds('Add 200 g of butter.')).toBeNull();
  });
  it('takes the longest time in a step', () => {
    expect(stepSeconds('Sear for 2 minutes, then roast for 12 minutes.')).toBe(720);
  });
});

describe('clock', () => {
  it('formats', () => {
    expect(clock(252)).toBe('4:12');
    expect(clock(3900)).toBe('1:05:00');
  });
});
