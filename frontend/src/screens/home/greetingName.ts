/**
 * The name Home greets with: one short word that reads like a name. A real
 * name gives its first word ("Mariia Baranauskas" → "Mariia", "Anne-Marie"
 * stays). A handle — an email, a username, or a word with digits, dots or
 * underscores — gives its first readable part ("qa-scrolltop-2026" → "Qa",
 * "mariia.baranauskas" → "Mariia"), so a long account name never fills the
 * header with "…".
 */

const HANDLE_CHARS = /[\d_.@+]/;
const HANDLE_SPLIT = /[\s\d_.@+\-]+/;

function capitalize(word: string): string {
  return word === word.toLowerCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

function fromHandle(handle: string): string | null {
  const part = handle.split(HANDLE_SPLIT).find((p) => p.length >= 2);
  return part ? capitalize(part) : null;
}

export function greetingName(input: { fullName?: string | null; username?: string | null; email?: string | null }, fallback: string): string {
  const first = (input.fullName ?? '').trim().split(/\s+/)[0] ?? '';
  if (first) {
    if (!HANDLE_CHARS.test(first)) return first;
    const short = fromHandle(first);
    if (short) return short;
  }
  for (const handle of [input.username, input.email?.split('@')[0]]) {
    const short = handle ? fromHandle(handle.trim()) : null;
    if (short) return short;
  }
  return fallback;
}
