import { daysLeft, itemWorth, rescueIdea, rescueItems } from '../mission';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { ForYouItem } from '@/recipes/rotation';

const now = new Date(2026, 10, 4, 9, 0);

const item = (id: string, name: string, expiration_date: string | null, extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({ id, user_id: 'u', name, category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'pcs', is_open: false, expiration_date, price_per_unit: null, use_first_score: 0, created_at: '', updated_at: '', ...extra }) as InventoryItem;

const recipe = (id: string, ingredient_names: string[], matched: number, total: number, missing: string[] = []): ForYouItem =>
  ({ id, recipe_key: id, title: id, image_url: null, cuisine: null, minutes: 5, kcal_per_serving: null, matched, total, expiring_used: 0, missing, ingredient_names }) as ForYouItem;

describe('rescue mission rules', () => {
  it('counts local days, negative when past', () => {
    expect(daysLeft('2026-11-04', now)).toBe(0);
    expect(daysLeft('2026-11-05', now)).toBe(1);
    expect(daysLeft('2026-11-03', now)).toBe(-1);
    expect(daysLeft(null, now)).toBeNull();
    expect(daysLeft('soon', now)).toBeNull();
  });

  it('takes today to the day after tomorrow, soonest first, never the freezer or a past date', () => {
    const list = rescueItems(
      [
        item('a', 'Spinach', '2026-11-06'),
        item('b', 'Yogurt', '2026-11-04'),
        item('c', 'Milk', '2026-11-05'),
        item('d', 'Cheese', '2026-11-07'),
        item('e', 'Ham', '2026-11-03'),
        item('f', 'Peas', '2026-11-04', { location: 'freezer' }),
        item('g', 'Eggs', null),
        item('h', 'Cream', '2026-11-04', { quantity: 0 }),
        item('family_x', 'Butter', '2026-11-04'),
      ],
      now,
    );
    expect(list.map((i) => i.id)).toEqual(['b', 'c', 'a']);
  });

  it('is worth price × quantity only when there is a price', () => {
    expect(itemWorth({ price_per_unit: 1.9, quantity: 1 })).toBe(1.9);
    expect(itemWorth({ price_per_unit: 0.75, quantity: 3 })).toBe(2.25);
    expect(itemWorth({ price_per_unit: null, quantity: 3 })).toBeNull();
    expect(itemWorth({ price_per_unit: 0, quantity: 3 })).toBeNull();
  });

  it('suggests a mostly covered recipe that uses the product, fewest to buy first', () => {
    const recipes = [
      recipe('far', ['yogurt', 'mango', 'granola', 'honey'], 1, 4, ['mango', 'granola', 'honey']),
      recipe('bowl', ['yogurt', 'berries', 'oats'], 2, 3, ['oats']),
      recipe('full', ['yogurt', 'berries'], 2, 2),
      recipe('other', ['pasta', 'tomato'], 2, 2),
    ];
    expect(rescueIdea({ name: 'Yogurt' }, recipes)?.id).toBe('full');
    expect(rescueIdea({ name: 'Salmon' }, recipes)).toBeNull();
    expect(rescueIdea({ name: 'Yogurt' }, [])).toBeNull();
  });
});
