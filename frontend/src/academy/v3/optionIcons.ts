/**
 * A calm line icon beside a choice option (Academy N5, 7 Dec 2026): the first
 * keyword rule that matches the option's English text names one of the app's
 * LineIcon shapes; no match, no icon. The server reads the English copy, so
 * every language gets the same icon; the app runs the same rules on the text
 * it shows when an older server sends none. Kept identical in
 * backend/src/academy/content/v3/optionIcons.ts and
 * frontend/src/academy/v3/optionIcons.ts.
 */

export const OPTION_ICONS = [
  'shelfTop', 'shelfMid', 'shelfBottom', 'fridgeDoor', 'freezer', 'fridge', 'counter', 'pantry', 'thermo',
  'egg', 'milk', 'cheese', 'meat', 'fish', 'veg', 'fruit', 'bread', 'water', 'coffee',
  'protein', 'carbs', 'fat', 'fibre', 'sugar', 'salt',
  'pan', 'pot', 'oven', 'knife', 'board', 'bowl', 'jar', 'scale',
  'basket', 'receipt', 'euro', 'tag', 'list',
  'run', 'dumbbell', 'heart', 'sleep', 'flame', 'clock', 'leaf', 'trash',
] as const;
export type OptionIcon = (typeof OPTION_ICONS)[number];

/** Most specific first: "top shelf" before "fridge", "°C" before a bare number. */
const RULES: ReadonlyArray<readonly [RegExp, OptionIcon]> = [
  [/\b(top|upper) shel/i, 'shelfTop'],
  [/\b(middle|centre|center) shel/i, 'shelfMid'],
  [/\b(bottom|lowest|lower) shel/i, 'shelfBottom'],
  [/\bdoor\b/i, 'fridgeDoor'],
  [/\bfreez|frozen|−18|-18/i, 'freezer'],
  [/\b(crisper|drawer)\b/i, 'veg'],
  [/\bfridge|refrigerat/i, 'fridge'],
  [/\bcounter|room temperature|worktop/i, 'counter'],
  [/\bpantry|cupboard|shelf-stable|dry store/i, 'pantry'],
  [/°\s?[CF]\b|thermometer|temperature|degrees/i, 'thermo'],
  [/\begg/i, 'egg'],
  [/\b(milk|yogh?urt|kefir|dairy)/i, 'milk'],
  [/\bcheese|feta|mozzarella|parmesan/i, 'cheese'],
  [/\b(fish|salmon|tuna|cod|seafood|prawn|shrimp|sardine|mackerel)/i, 'fish'],
  [/\b(meat|beef|pork|chicken|poultry|mince|steak|bacon|salami|ham|sausage|turkey)/i, 'meat'],
  [/\b(protein|whey|tofu|beans|lentil|legume)/i, 'protein'],
  [/\b(fibre|fiber|whole ?grain|bran)/i, 'fibre'],
  [/\b(sugar|syrup|sweet|honey|soda|candy|dessert|chocolate)/i, 'sugar'],
  [/\b(salt|sodium)/i, 'salt'],
  [/\b(fat|oil|butter|olive|avocado|nuts?)\b/i, 'fat'],
  [/\b(carb|oats?|rice|pasta|wheat|grain|potato)/i, 'carbs'],
  [/\b(bread|toast|loaf|dough|bun|bagel)/i, 'bread'],
  [/\b(vegetable|veg|salad|greens|spinach|carrot|onion|broccoli|tomato|pepper|cucumber|lettuce|herb)/i, 'veg'],
  [/\b(fruit|apple|banana|berr|orange|lemon|grape|pear)/i, 'fruit'],
  [/\b(coffee|caffeine|espresso|tea)\b/i, 'coffee'],
  [/\b(water|hydrat|drink|litre|liter|ml)\b/i, 'water'],
  [/\b(pan|fry|frying|sauté|saute|sear|stir-fr)/i, 'pan'],
  [/\b(pot|boil|simmer|soup|stew|steam)/i, 'pot'],
  [/\b(oven|bake|roast|grill|microwave)/i, 'oven'],
  [/\b(knife|chop|slice|dice|cut)/i, 'knife'],
  [/\bboard\b/i, 'board'],
  [/\b(container|jar|box|airtight|lid|wrap)/i, 'jar'],
  [/\b(bowl|plate|portion|serving|hand)/i, 'bowl'],
  [/\b(receipt|budget|spend|spent|price|cost|cheap|expensive)/i, 'receipt'],
  [/€|\beur(o|os)?\b/i, 'euro'],
  [/\b(label|offer|discount|deal|sale|brand)\b/i, 'tag'],
  [/\b(list|plan|planning)\b/i, 'list'],
  [/\b(shop|store|supermarket|market|basket|buy)/i, 'basket'],
  [/\b(bin|throw|waste|discard|compost)/i, 'trash'],
  [/\b(run|running|jog|walk|cardio|steps|sprint|interval)/i, 'run'],
  [/\b(lift|squat|weights?|strength|muscle|biceps|reps?|sets?|dumbbell|push-?up|plank)/i, 'dumbbell'],
  [/\b(heart|pulse|bpm)/i, 'heart'],
  [/\b(sleep|rest|recovery|night|bed)/i, 'sleep'],
  [/\b(kcal|calorie|energy)/i, 'flame'],
  [/\b\d+(\.\d+)?\s?(k?g|mg)\b|\bkilo|\bgram/i, 'scale'],
  [/\b(second|minute|hour|day|week|month|year)s?\b|\b\d+\s?(s|min|h)\b/i, 'clock'],
  [/\b(plant|leaf|seasonal|organic)/i, 'leaf'],
];

/** The icon for one option's English text, or null. */
export function optionIcon(text: string | undefined | null): OptionIcon | null {
  if (!text) return null;
  for (const [re, icon] of RULES) if (re.test(text)) return icon;
  return null;
}

/** Icons for a question's options; null when none matches (the question stays plain). */
export function optionIcons(texts: readonly (string | undefined | null)[]): (OptionIcon | null)[] | null {
  const out = texts.map(optionIcon);
  return out.some(Boolean) ? out : null;
}
