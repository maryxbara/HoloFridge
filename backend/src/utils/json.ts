/**
 * JSON Utility Functions
 * Safe JSON parsing with error handling
 */

/**
 * Strip markdown code fences that GPT sometimes wraps around JSON.
 * Handles ```json ... ```, ``` ... ```, and leading/trailing whitespace.
 */
function stripMarkdownFences(raw: string): string {
  let s = raw.trim();
  // Remove opening fence: ```json or ```
  if (s.startsWith('```')) {
    const firstNewline = s.indexOf('\n');
    if (firstNewline !== -1) {
      s = s.substring(firstNewline + 1);
    }
  }
  // Remove closing fence
  if (s.endsWith('```')) {
    s = s.substring(0, s.length - 3);
  }
  return s.trim();
}

export function safeJsonParse<T = any>(raw: string): { ok: true; value: T } | { ok: false; error: string } {
  // First try raw string as-is
  try {
    const v = JSON.parse(raw);
    return { ok: true, value: v };
  } catch (_firstErr) {
    // If direct parse fails, try stripping markdown fences
    try {
      const stripped = stripMarkdownFences(raw);
      const v = JSON.parse(stripped);
      return { ok: true, value: v };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "JSON parse error" };
    }
  }
}

