jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { holoLineForStep, timerFromText, type Mission } from '@/academy/missions';

const m: Mission = { id: 'recipe:x', title: 'Toast', minutes: 25, ingredients: [], steps: [{ text: 'a' }, { text: 'b' }, { text: 'c' }] };
const LINES = ['academy.holo.cook_next', 'academy.holo.cook_quiet', 'academy.holo.cook_ready', 'academy.holo.cook_dough'];

it('reads a timer from the step words (25 Nov 2026)', () => {
  expect(timerFromText('запікайте 12–15 хвилин до м’якості')).toBe(15 * 60);
  expect(timerFromText('Bake 22 to 25 minutes')).toBe(25 * 60);
  expect(timerFromText('Simmer 1.5 hours')).toBe(90 * 60);
  expect(timerFromText('Розігрійте духовку до 190°C.')).toBeNull();
});

it('Holo speaks about the step on screen, not a random one', () => {
  expect(holoLineForStep(m, 1, 'Розріжте помідори навпіл і запікайте', true, LINES)).toBe('academy.holo.cook_timer');
  expect(holoLineForStep(m, 1, 'Fry the onion until soft', false, LINES)).toBe('academy.holo.cook_onion');
  expect(holoLineForStep(m, 2, 'Намастіть суміш на тост.', false, LINES)).toBe('academy.holo.cook_done');
  expect(holoLineForStep(m, 1, 'Намастіть суміш на тост.', false, LINES)).not.toBe('academy.holo.cook_dough');
});
