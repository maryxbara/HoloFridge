/**
 * resolveProductEmoji — the SINGLE source of truth for product emojis.
 *
 * Every screen that renders a product icon (the "Add manually" flow, the Home
 * page, item details, etc.) and every place that persists an item's `emoji`
 * MUST go through this one function so the add flow and the Home page can never
 * disagree about which icon a product uses.
 *
 * Resolution order (most specific wins):
 *   a. exact product-name match — the explicit/stored/catalog emoji or the
 *      dedicated per-product Holo asset keyed by name (case-insensitive,
 *      trimmed, all supported languages). e.g. "burrata" → emoji_0072, never 🧀.
 *   b. specific keyword match (word / substring across every language).
 *   c. category fallback.
 *   d. generic default (📦).
 *
 * The result is ALWAYS a Holo asset id (e.g. "emoji_0072") — the app renders
 * only its own emoji set, never system glyphs. Every Unicode the catalog can
 * produce is mapped to an asset in UNICODE_TO_HOLO.
 */

import { getProductIcon } from '@/utils/productIcons';
import { resolveHoloId } from '@/lib/emoji/holoEmojiMap';
import { stripStorageModifiers } from '@/lib/emoji/storageModifiers';

/** The ice-cubes asset (🧊 / ❄️). */
const ICE_ASSET = 'emoji_0059';

const DEFAULT_UNICODE = '📦';

export function resolveProductEmoji(
  name: string,
  category?: string,
  emoji?: string | null,
): string {
  // getProductIcon already applies exact catalog/i18n name match (all supported
  // languages) → keyword → category → 📦. Its result is either a Holo asset id
  // or a Unicode emoji.
  const catalogEmoji = getProductIcon(name, category);

  // Respect an explicit/stored emoji when present, otherwise use the catalog
  // resolution as the hint. `resolveHoloId` mirrors <HoloEmoji> exactly:
  //   stored/explicit Holo id  >  dedicated asset by name  >  Unicode → asset.
  // This guarantees the persisted value equals what every screen renders.
  const hint = emoji && emoji.trim() ? emoji.trim() : catalogEmoji;

  let holoId = resolveHoloId(hint, name) ?? resolveHoloId(catalogEmoji, name);

  // B1.3 (8 Oct): an item saved before the frozen fix may carry the ice asset
  // as its stored emoji. A frozen *product* is never ice, so when the stored
  // value is ice and the name has a product in it, resolve from the catalog.
  if (holoId === ICE_ASSET) {
    const lower = name.toLowerCase().trim();
    const rest = stripStorageModifiers(lower);
    if (rest && rest !== lower) holoId = resolveHoloId(catalogEmoji, rest) ?? holoId;
  }
  if (holoId) return holoId;

  // Only Holo assets, never system glyphs: every Unicode the catalog can
  // produce has a UNICODE_TO_HOLO entry, so this is a safety net for
  // unexpected stored emojis.
  return GENERIC_PRODUCT_EMOJI;
}

/** The plain box: what `resolveProductEmoji` returns when nothing matched. */
export const GENERIC_PRODUCT_EMOJI: string = resolveHoloId(DEFAULT_UNICODE) ?? DEFAULT_UNICODE;

/**
 * Resolve one product that is known under several names — the name the user
 * sees and the English one the server sends alongside it, for instance. The
 * first name that resolves to a real product wins; the box only when none does.
 */
export function resolveProductEmojiForNames(
  names: ReadonlyArray<string | null | undefined>,
  category?: string,
): string {
  for (const name of names) {
    if (!name || !name.trim()) continue;
    const resolved = resolveProductEmoji(name, category);
    if (resolved !== GENERIC_PRODUCT_EMOJI) return resolved;
  }
  return GENERIC_PRODUCT_EMOJI;
}

export default resolveProductEmoji;
