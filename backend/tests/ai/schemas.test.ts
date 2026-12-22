/**
 * Keeps the two representations of each task schema in step (B4.2), and keeps
 * nutrition out of all of them (plan principle 2: numbers never come from the
 * model).
 *
 * The JSON Schema is what the model is told; the zod schema is what the server
 * believes. If they drift, the model can be strict about a shape the server then
 * rejects — or worse, the server can accept a key the model was never meant to
 * produce.
 */

import { TASK_SCHEMAS, FORBIDDEN_NUTRITION_KEYS, schemaForTask } from '../../src/ai/schemas';

type JsonObjectSchema = {
  type?: string | string[];
  properties?: Record<string, JsonObjectSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonObjectSchema;
};

/** Every object node in a JSON Schema tree, depth first. */
function objectNodes(node: JsonObjectSchema, path = '$'): Array<{ path: string; node: JsonObjectSchema }> {
  const out: Array<{ path: string; node: JsonObjectSchema }> = [];
  if (node.type === 'object' || node.properties) out.push({ path, node });
  for (const [key, child] of Object.entries(node.properties ?? {})) {
    out.push(...objectNodes(child, `${path}.${key}`));
  }
  if (node.items) out.push(...objectNodes(node.items, `${path}[]`));
  return out;
}

const tasks = Object.keys(TASK_SCHEMAS) as Array<keyof typeof TASK_SCHEMAS>;

describe.each(tasks)('%s schema', (task) => {
  const { name, jsonSchema, zod } = TASK_SCHEMAS[task];
  const root = jsonSchema as JsonObjectSchema;

  it('has a format name OpenAI accepts', () => {
    expect(name).toMatch(/^[a-z0-9_]+$/);
    expect(schemaForTask(task)?.name).toBe(name);
  });

  it('closes every object (additionalProperties: false, all keys required)', () => {
    // OpenAI strict mode demands both; this is also what makes an invented
    // kcal a rejection rather than a value.
    for (const { path, node } of objectNodes(root)) {
      expect({ path, additionalProperties: node.additionalProperties }).toEqual({ path, additionalProperties: false });
      expect({ path, required: [...(node.required ?? [])].sort() }).toEqual({
        path,
        required: Object.keys(node.properties ?? {}).sort(),
      });
    }
  });

  it('names no nutrition key anywhere (meal_photo, inventory_nutrition: only inside their per-100 estimate)', () => {
    // meal_photo's per_100g is the model's estimate for items no database has (Mariia, 12 Oct);
    // the server checks it and uses it only then (photo/analyze.ts `plausiblePer100`).
    // inventory_nutrition's per_100 is the same exception for fridge products (Mariia, 20 Oct;
    // nutrition/enrich.ts).
    const estimateKey = ({ meal_photo: '.per_100g', inventory_nutrition: '.per_100' } as Record<string, string>)[task];
    const outside = estimateKey ? objectNodes(root).filter(({ path }) => !path.endsWith(estimateKey)) : objectNodes(root);
    const names = outside.flatMap(({ node: n }) => Object.keys(n.properties ?? {})).map((n) => n.toLowerCase());
    for (const forbidden of FORBIDDEN_NUTRITION_KEYS) {
      expect(names).not.toContain(forbidden);
    }
  });

  it('zod rejects an extra top-level nutrition key', () => {
    // Build a value zod accepts by asking the schema for its own shape is more
    // than this test needs; a wrong-shaped object with kcal must fail, and the
    // issue list must mention the unrecognised key so the rejection is about
    // the key and not only about missing fields.
    const result = zod.safeParse({ kcal: 100 });
    expect(result.success).toBe(false);
    if (!result.success) {
      const codes = result.error.issues.map((i) => i.code);
      expect(codes).toContain('unrecognized_keys');
    }
  });

  it('zod requires the same top-level keys as the JSON Schema', () => {
    const result = zod.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const missing = result.error.issues
        .filter((i) => i.code === 'invalid_type' && i.path.length === 1)
        .map((i) => String(i.path[0]))
        .sort();
      expect(missing).toEqual([...(root.required ?? [])].sort());
    }
  });
});

describe('meal_photo in particular', () => {
  it('accepts the documented example', () => {
    const r = TASK_SCHEMAS.meal_photo.zod.safeParse({
      is_food: true,
      items: [
        {
          name: 'Сир',
          name_en: 'cheese',
          grams_estimate: 40,
          confidence: 'high',
          barcode_visible: '4820000000000',
          matches_inventory_hint: 'Cheese',
        },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('rejects kcal inside an item', () => {
    const r = TASK_SCHEMAS.meal_photo.zod.safeParse({
      is_food: true,
      items: [
        {
          name: 'Сир',
          name_en: 'cheese',
          grams_estimate: 40,
          confidence: 'high',
          barcode_visible: null,
          matches_inventory_hint: null,
          kcal: 160,
        },
      ],
    });
    expect(r.success).toBe(false);
  });
});
