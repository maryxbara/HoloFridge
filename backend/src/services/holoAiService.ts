/**
 * HOLO AI (strict JSON)
 * Generates structured meal/recipe/shopping/tips outputs using GPT.
 *
 * Used by:
 * - /api/ai/holo (core JSON)
 * - /api/ai/holo/chat (chat wrapper)
 * - Optional integration inside /api/chat
 */

import { z } from 'zod';
import type OpenAI from 'openai';
import { openai } from './aiService.js';
import { supabase } from '../config/supabase.js';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const HoloTaskSchema = z.enum(['expiry_check', 'recipe_suggest', 'shopping_list', 'tips', 'plan_meals']);
export type HoloTask = z.infer<typeof HoloTaskSchema>;

export const InventoryItemSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    qty: z.number().finite(),
    unit: z.string().min(1),
    expires_on: z.string().regex(ISO_DATE_REGEX).optional(),
    opened: z.boolean().optional().default(false),
    category: z.string().optional().default('other'),
  })
  .strict();

export const FridgeSnapshotSchema = z
  .object({
    today: z.string().regex(ISO_DATE_REGEX),
    language: z.string().min(2),
    user_preferences: z
      .object({
        servings: z.number().int().positive().optional(),
        max_cook_time_min: z.number().int().positive().optional(),
        diet: z.string().optional(),
        allergies: z.array(z.string()).optional(),
        dislikes: z.array(z.string()).optional(),
        cuisine_preference: z.array(z.string()).optional(),
        avoid_ingredients: z.array(z.string()).optional(),
      })
      .strict(),
    inventory: z.array(InventoryItemSchema).default([]),
  })
  .strict();

export const HoloInputSchema = z
  .object({
    task: HoloTaskSchema,
    request: z.string().min(1),
    fridge_snapshot: FridgeSnapshotSchema,
  })
  .strict();

const UseSoonSchema = z
  .object({
    name: z.string(),
    days_left: z.number(),
    reason: z.string(),
  })
  .strict();

const RecipeSchema = z
  .object({
    title: z.string(),
    time_min: z.number(),
    why_this: z.string(),
    ingredients: z.array(
      z
        .object({
          name: z.string(),
          qty: z.number(),
          unit: z.string(),
        })
        .strict()
    ),
    steps: z.array(z.string()),
  })
  .strict();

const ShoppingItemSchema = z
  .object({
    name: z.string(),
    qty: z.number(),
    unit: z.string(),
    why: z.string(),
  })
  .strict();

const TipSchema = z
  .object({
    type: z.enum(['storage', 'cooking', 'fridge']),
    text: z.string(),
  })
  .strict();

export const OutputUnifiedSchema = z
  .object({
    use_soon: z.array(UseSoonSchema),
    recipes: z.array(RecipeSchema),
    shopping_list: z.array(ShoppingItemSchema),
    tips: z.array(TipSchema),
    one_question: z.union([z.string().nullable(), z.null()]).nullable(),
  })
  .strict();

export const OutputExpirySchema = z
  .object({
    use_soon: z.array(UseSoonSchema),
    recipes: z.array(RecipeSchema).max(1).optional().default([]),
    shopping_list: z.array(ShoppingItemSchema).max(0).optional().default([]),
    tips: z.array(TipSchema).optional().default([]),
    one_question: z.union([z.string().nullable(), z.null()]).nullable().optional().default(null),
  })
  .strict();

export const OutputRecipesSchema = z
  .object({
    recipes: z.array(RecipeSchema).min(1),
    use_soon: z.array(UseSoonSchema).optional().default([]),
    shopping_list: z.array(ShoppingItemSchema).optional().default([]),
    tips: z.array(TipSchema).optional().default([]),
    one_question: z.union([z.string().nullable(), z.null()]).nullable().optional().default(null),
  })
  .strict();

export const OutputShoppingSchema = z
  .object({
    shopping_list: z.array(ShoppingItemSchema).min(1),
    use_soon: z.array(UseSoonSchema).max(0).optional().default([]),
    recipes: z.array(RecipeSchema).max(0).optional().default([]),
    tips: z.array(TipSchema).optional().default([]),
    one_question: z.union([z.string().nullable(), z.null()]).nullable().optional().default(null),
  })
  .strict();

export const OutputTipsSchema = z
  .object({
    tips: z.array(TipSchema).min(1),
    use_soon: z.array(UseSoonSchema).max(0).optional().default([]),
    recipes: z.array(RecipeSchema).max(0).optional().default([]),
    shopping_list: z.array(ShoppingItemSchema).max(0).optional().default([]),
    one_question: z.union([z.string().nullable(), z.null()]).nullable().optional().default(null),
  })
  .strict();

export type HoloOutputUnified = z.infer<typeof OutputUnifiedSchema>;

const HOLO_SYSTEM_PROMPT = `
You are HOLO, the AI fridge assistant inside the HOLO FRIDGE app.

PRIMARY GOAL:
Help the user with:
1) Items expiring soon
2) Best recipes using current inventory (prioritize expiring items first)
3) A minimal shopping list only if needed
4) Brief tips on storage, cooking, and improving fridge organization

HARD RULES:
- Always use ONLY the provided inventory (after merge) as the source of available ingredients.
- Do NOT invent ingredients that are not in inventory.
- If an ingredient is missing but necessary, put it ONLY in "shopping_list" and keep it minimal.
- Prioritize recipes that use items with the smallest "days_left".
- Be concise. No long explanations, no side topics.
- If critical info is missing (like servings or max cook time), ask at most ONE question in "one_question".
- Output MUST be valid JSON ONLY (no markdown, no extra text).

LANGUAGE:
- Respond in the language specified in fridge_snapshot.language.

OUTPUT JSON FORMAT:
{
  "use_soon": [
    {"name": "string", "days_left": number, "reason": "string"}
  ],
  "recipes": [
    {
      "title": "string",
      "time_min": number,
      "why_this": "string",
      "ingredients": [{"name": "string", "qty": number, "unit": "string"}],
      "steps": ["string"]
    }
  ],
  "shopping_list": [
    {"name": "string", "qty": number, "unit": "string", "why": "string"}
  ],
  "tips": [
    {"type": "storage|cooking|fridge", "text": "string"}
  ],
  "one_question": null
}
`.trim();

function modeHint(task: HoloTask): string {
  switch (task) {
    case 'expiry_check':
      return "MODE: expiry_check. Return only 'use_soon' and optionally 1 short recipe. Keep shopping_list empty; tips optional but brief.";
    case 'recipe_suggest':
      return "MODE: recipe_suggest. Return only 'recipes' (short). Add shopping_list only if strictly necessary.";
    case 'shopping_list':
      return "MODE: shopping_list. Return only 'shopping_list' based on request and fridge_snapshot.";
    case 'tips':
      return "MODE: tips. Return only 'tips' (storage, cooking, fridge). Keep other arrays empty.";
    default:
      return "MODE: plan_meals. Return all fields per schema (short).";
  }
}

function schemaExcerpt(task: HoloTask): string {
  switch (task) {
    case 'expiry_check':
      return JSON.stringify(
        { use_soon: [{ name: 'string', days_left: 1, reason: 'string' }], recipes: [{ title: 'string' }], shopping_list: [], tips: [], one_question: null },
        null,
        2
      );
    case 'recipe_suggest':
      return JSON.stringify(
        { recipes: [{ title: 'string', time_min: 10, why_this: 'string', ingredients: [{ name: 'string', qty: 1, unit: 'string' }], steps: ['string'] }], shopping_list: [], tips: [], one_question: null },
        null,
        2
      );
    case 'shopping_list':
      return JSON.stringify(
        { shopping_list: [{ name: 'string', qty: 1, unit: 'string', why: 'string' }], tips: [], one_question: null },
        null,
        2
      );
    case 'tips':
      return JSON.stringify(
        { tips: [{ type: 'storage', text: 'string' }], one_question: null },
        null,
        2
      );
    default:
      return JSON.stringify(
        {
          use_soon: [{ name: 'string', days_left: 1, reason: 'string' }],
          recipes: [{ title: 'string', time_min: 10, why_this: 'string', ingredients: [{ name: 'string', qty: 1, unit: 'string' }], steps: ['string'] }],
          shopping_list: [{ name: 'string', qty: 1, unit: 'string', why: 'string' }],
          tips: [{ type: 'fridge', text: 'string' }],
          one_question: null,
        },
        null,
        2
      );
  }
}

type ISODate = `${number}-${number}-${number}`;

function toISODate(input: string | null | undefined, fallback: ISODate): ISODate {
  if (typeof input === 'string' && ISO_DATE_REGEX.test(input)) return input as ISODate;
  return fallback;
}

export function daysLeft(today: ISODate, expiresOn: ISODate): number {
  const t = new Date(`${today}T00:00:00Z`).getTime();
  const e = new Date(`${expiresOn}T00:00:00Z`).getTime();
  return Math.floor((e - t) / (24 * 3600 * 1000));
}

export function trimInventoryByUrgency(
  snapshot: z.infer<typeof FridgeSnapshotSchema>,
  maxItems = 50
): z.infer<typeof FridgeSnapshotSchema> {
  const today = snapshot.today as ISODate;

  const withDays = snapshot.inventory.map((item) => ({
    item,
    days: daysLeft(today, toISODate(item.expires_on, today)),
  }));

  withDays.sort((a, b) => a.days - b.days);

  return {
    ...snapshot,
    inventory: withDays.slice(0, maxItems).map(({ item }) => ({
      ...item,
      expires_on: toISODate(item.expires_on, today),
      opened: item.opened ?? false,
      category: item.category ?? 'other',
    })),
  };
}

export type HomeProduct = {
  id: string;
  name: string;
  qty: number;
  unit: string;
  category?: string;
  expires_on?: string;
  opened?: boolean;
};

export async function getHomeProducts(userId?: string): Promise<HomeProduct[]> {
  if (!userId) return [];

  const { data, error } = await supabase
    .from('inventory_items')
    .select('id, name, quantity, unit, category, expiration_date, is_open')
    .eq('user_id', userId)
    .limit(200);

  if (error) {
    console.warn('[HOLO] Failed to load home products:', error.message);
    return [];
  }

  return (
    data?.map((row: any) => ({
      id: String(row.id),
      name: String(row.name),
      qty: Number(row.quantity ?? 0),
      unit: String(row.unit ?? 'unit'),
      category: row.category ? String(row.category) : undefined,
      expires_on: row.expiration_date ? String(row.expiration_date) : undefined,
      opened: row.is_open === true,
    })) || []
  );
}

export function mergeHomeProducts(
  snapshot: z.infer<typeof FridgeSnapshotSchema>,
  home: HomeProduct[]
): z.infer<typeof FridgeSnapshotSchema> {
  const today = snapshot.today as ISODate;
  const key = (name: string, unit: string) => `${name.trim().toLowerCase()}|${unit.trim().toLowerCase()}`;

  const map = new Map<string, z.infer<typeof InventoryItemSchema>>();

  snapshot.inventory.forEach((it) => {
    map.set(key(it.name, it.unit), {
      ...it,
      expires_on: toISODate(it.expires_on, today),
      opened: it.opened ?? false,
      category: it.category ?? 'other',
    });
  });

  home.forEach((hp) => {
    const k = key(hp.name, hp.unit);
    const expiresOn = toISODate(hp.expires_on, today);
    const opened = hp.opened === true;
    const category = hp.category ?? 'other';

    if (map.has(k)) {
      const cur = map.get(k)!;
      const curQty = Number(cur.qty ?? 0);
      const nextQty = curQty + (Number(hp.qty ?? 0) || 0);
      const curExpires = toISODate(cur.expires_on, today);
      const earliest = daysLeft(today, expiresOn) < daysLeft(today, curExpires) ? expiresOn : curExpires;

      map.set(k, {
        ...cur,
        qty: nextQty,
        expires_on: earliest,
        opened: cur.opened || opened,
        category: cur.category || category,
      });
      return;
    }

    map.set(k, {
      id: hp.id || `home_${hp.name}_${hp.unit}`,
      name: hp.name,
      qty: Number(hp.qty ?? 0) || 0,
      unit: hp.unit,
      category,
      expires_on: expiresOn,
      opened,
    });
  });

  return { ...snapshot, inventory: Array.from(map.values()) };
}

async function callModel(
  task: HoloTask,
  request: string,
  fridgeSnapshot: z.infer<typeof FridgeSnapshotSchema>,
  opts?: { temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<string> {
  if (!openai) {
    throw new Error('OpenAI not available (missing OPENAI_API_KEY)');
  }

  const temperature = opts?.temperature ?? 0.3;
  const maxTokens = opts?.maxTokens ?? 600;
  const timeoutMs = opts?.timeoutMs ?? 25_000;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const userPayload = JSON.stringify({ task, request, fridge_snapshot: fridgeSnapshot }, null, 2);
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: HOLO_SYSTEM_PROMPT },
      { role: 'user', content: `${modeHint(task)}\n\n${userPayload}` },
    ];

    const completion = await openai.chat.completions.create(
      {
        model: 'gpt-4o-mini',
        messages,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      },
      { signal: controller.signal } as any
    );

    return completion.choices[0]?.message?.content?.trim() ?? '';
  } finally {
    clearTimeout(timeout);
  }
}

async function repairToValidJSON(
  task: HoloTask,
  broken: string,
  opts?: { temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<string> {
  if (!openai) {
    throw new Error('OpenAI not available (missing OPENAI_API_KEY)');
  }

  const temperature = opts?.temperature ?? 0.2;
  const maxTokens = opts?.maxTokens ?? 500;
  const timeoutMs = opts?.timeoutMs ?? 20_000;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: HOLO_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `${modeHint(task)}

Return ONLY valid JSON following this schema exactly:
${schemaExcerpt(task)}

Here is your previous (invalid) output. Fix it to valid JSON, do not add commentary:
${broken}`,
      },
    ];

    const completion = await openai.chat.completions.create(
      {
        model: 'gpt-4o-mini',
        messages,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      },
      { signal: controller.signal } as any
    );

    return completion.choices[0]?.message?.content?.trim() ?? '';
  } finally {
    clearTimeout(timeout);
  }
}

function pickOutputSchema(task: HoloTask) {
  switch (task) {
    case 'expiry_check':
      return OutputExpirySchema;
    case 'recipe_suggest':
      return OutputRecipesSchema;
    case 'shopping_list':
      return OutputShoppingSchema;
    case 'tips':
      return OutputTipsSchema;
    default:
      return OutputUnifiedSchema;
  }
}

export async function generateHoloJson(params: {
  userId?: string;
  task: HoloTask;
  request: string;
  fridgeSnapshot: z.infer<typeof FridgeSnapshotSchema>;
}): Promise<any> {
  const home = await getHomeProducts(params.userId);
  const merged = mergeHomeProducts(params.fridgeSnapshot, home);
  const snapshot = trimInventoryByUrgency(merged, 50);

  const raw = await callModel(params.task, params.request, snapshot, {
    temperature: 0.3,
    maxTokens: params.task === 'recipe_suggest' ? 700 : 600,
    timeoutMs: 25_000,
  });

  const schema = pickOutputSchema(params.task);

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const validated = schema.safeParse(parsed);
  if (validated.success) {
    return validated.data;
  }

  const repairedRaw = await repairToValidJSON(params.task, raw || 'N/A (empty output)');
  const repaired = JSON.parse(repairedRaw);
  const revalidated = schema.safeParse(repaired);
  if (!revalidated.success) {
    throw new Error('Model output did not match schema after repair');
  }
  return revalidated.data;
}

export function jsonToChatText(out: Partial<HoloOutputUnified>): string {
  const lines: string[] = [];

  if (out.use_soon?.length) {
    lines.push('Use soon:');
    out.use_soon.slice(0, 5).forEach((u) => {
      lines.push(`• ${u.name} (${u.days_left}d): ${u.reason}`);
    });
  }

  if (out.recipes?.length) {
    lines.push(lines.length ? '' : 'Recipes:');
    if (!lines.includes('Recipes:')) lines.push('Recipes:');
    out.recipes.slice(0, 3).forEach((r) => {
      lines.push(`\n${r.title} — ${r.time_min} min`);
      lines.push(`${r.why_this}`);
      lines.push('Ingredients:');
      r.ingredients.forEach((i) => lines.push(`- ${i.qty} ${i.unit} ${i.name}`));
      lines.push('Steps:');
      r.steps.slice(0, 8).forEach((s, idx) => lines.push(`${idx + 1}. ${s}`));
    });
  }

  if (out.shopping_list?.length) {
    lines.push(lines.length ? '' : 'Shopping (minimal):');
    if (!lines.includes('Shopping (minimal):')) lines.push('Shopping (minimal):');
    out.shopping_list.slice(0, 10).forEach((s) => {
      lines.push(`• ${s.name} ${s.qty}${s.unit} — ${s.why}`);
    });
  }

  if (out.tips?.length) {
    lines.push(lines.length ? '' : 'Tips:');
    if (!lines.includes('Tips:')) lines.push('Tips:');
    out.tips.slice(0, 6).forEach((t) => {
      lines.push(`• [${t.type}] ${t.text}`);
    });
  }

  if (out.one_question) {
    lines.push(lines.length ? '' : '');
    lines.push(`Question: ${out.one_question}`);
  }

  return lines.join('\n').trim() || 'OK';
}

export function redactBody(o: unknown): unknown {
  try {
    const j = JSON.parse(JSON.stringify(o));
    if (j?.fridge_snapshot?.inventory?.length > 50) {
      j.fridge_snapshot.inventory = `...${j.fridge_snapshot.inventory.length} items...`;
    }
    return j;
  } catch {
    return '[unserializable]';
  }
}

