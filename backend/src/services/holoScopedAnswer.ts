/**
 * Scoped Holo chat — answer shape.
 *
 * The recipe- and shopping-scoped chat paths return the same card structure, so
 * the narrowing lives here and both services import it rather than keeping a
 * copy each. This is hand-written narrowing on purpose: it accepts whatever the
 * model returned and drops what it cannot use, without a rejection path.
 */

/** One replacement the recipe chat offers for a single ingredient. */
export interface ScopedSwapOption {
  name: string;
  amount: string;
  note: string;
}

/** "What can I use instead of X" — the recipe panel renders this as a picker. */
export interface ScopedSwap {
  ingredient: string;
  options: ScopedSwapOption[];
}

/** Structured scoped-chat answer rendered as a card by the recipe/shopping panels. */
export interface ScopedAnswer {
  title: string;
  intro: string;
  bullets: string[];
  steps: string[];
  note: string;
  swap?: ScopedSwap;
}

function parseSwap(value: unknown): ScopedSwap | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  const ingredient = typeof v.ingredient === "string" ? v.ingredient.trim() : "";
  const options = Array.isArray(v.options)
    ? v.options
        .map((o): ScopedSwapOption | null => {
          if (!o || typeof o !== "object") return null;
          const r = o as Record<string, unknown>;
          const name = typeof r.name === "string" ? r.name.trim() : "";
          if (!name) return null;
          return {
            name,
            amount: typeof r.amount === "string" ? r.amount.trim() : "",
            note: typeof r.note === "string" ? r.note.trim() : "",
          };
        })
        .filter((o): o is ScopedSwapOption => o !== null)
        .slice(0, 3)
    : [];
  if (!ingredient || options.length === 0) return undefined;
  return { ingredient, options };
}

/**
 * Read the card fields out of a scoped-chat model reply and flatten them into
 * plain text as well, so clients that only show `message` (and the transcript
 * we feed back as conversation context) still read correctly.
 */
export function parseScopedAnswer(v: Record<string, unknown>): { answer: ScopedAnswer | null; text: string } {
  const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const list = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string" && !!entry.trim()).slice(0, 6)
      : [];

  const title = str(v.title);
  const intro = str(v.intro);
  const bullets = list(v.bullets);
  const steps = list(v.steps);
  const note = str(v.note);
  const swap = parseSwap(v.swap);
  if (!title && !intro && !bullets.length && !steps.length && !note && !swap) {
    return { answer: null, text: "" };
  }

  const text = [
    title,
    intro,
    ...bullets.map((b) => `- ${b}`),
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    ...(swap ? swap.options.map((o) => `- ${[o.name, o.amount].filter(Boolean).join(", ")}${o.note ? ` (${o.note})` : ""}`) : []),
    note,
  ]
    .filter(Boolean)
    .join("\n");

  return { answer: { title, intro, bullets, steps, note, ...(swap ? { swap } : {}) }, text };
}

/**
 * Which of the context names the answer actually mentions.
 *
 * The product dictionary is frontend-only, so the model can only echo the name
 * the user stored ("Tofu") even when it answers in Ukrainian. Reporting the
 * mentioned names under `grounding.used_from_inventory` lets the client swap in
 * the localized name, the same way it already does for the deterministic
 * expiry answers. Longest first so a name containing another one wins.
 */
export function namesMentionedIn(text: string, names: string[]): string[] {
  if (!text) return [];
  const haystack = text.toLowerCase();
  const seen = new Set<string>();
  const mentioned: string[] = [];
  for (const raw of [...names].sort((a, b) => b.length - a.length)) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    if (!haystack.includes(key)) continue;
    seen.add(key);
    mentioned.push(name);
  }
  return mentioned;
}
