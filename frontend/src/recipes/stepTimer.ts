/**
 * A timer for any recipe step (17 Nov 2026, Mariia: "in all recipes timer").
 *
 * Reads the time a step names, in the app's 15 languages: "simmer for 20
 * minutes", "16 to 18 minutes" (the upper end, so nothing is undercooked),
 * "1 hour", "1½ hours", "30 seconds", "варіть 20 хв", "2–3 Minuten". A step
 * with no time has no timer. Nothing is guessed: no number, no timer.
 */

const UNITS: { re: RegExp; seconds: number }[] = [
  // hours
  {
    re: /^(h|hr|hrs|hour|hours|год|години|годин|годину|ч|час|часа|часов|std|stunde|stunden|heure|heures|hora|horas|ora|ore|uur|godz|godzina|godziny|godzin|val|valanda|valandos|valandų|timme|timmar|time|timer|tunti|tuntia|tunnin|oră|ore)\.?$/i,
    seconds: 3600,
  },
  // minutes
  {
    re: /^(m|min|mins|minute|minutes|хв|хвилина|хвилини|хвилин|мин|минута|минуты|минут|minute|minuten|minuto|minutos|minuti|minuut|minuten|minuta|minuty|minut|minutė|minutės|minučių|minuter|minutter|minuutti|minuuttia|minuutin|minute|minut)\.?$/i,
    seconds: 60,
  },
  // seconds
  {
    re: /^(s|sec|secs|second|seconds|сек|секунд|секунди|секунда|секунды|sekunde|sekunden|seconde|secondes|segundo|segundos|secondo|secondi|seconde|sekunda|sekundy|sekund|sekundė|sekundės|sekundžių|sekunder|sekunti|sekuntia|secundă|secunde)\.?$/i,
    seconds: 1,
  },
];

const NUM = '(\\d*½|\\d+(?:[.,]\\d+)?)';
const RANGE = new RegExp(`${NUM}(?:\\s*(?:-|–|—|to|до|bis|à|a|al|tot|do|iki|till|til|–)\\s*${NUM})?\\s*([^\\s\\d.,;:)]+)`, 'gi');

function toNumber(raw: string): number {
  if (raw.includes('½')) return (raw.replace('½', '') ? Number(raw.replace('½', '')) : 0) + 0.5;
  return Number(raw.replace(',', '.'));
}

/** Seconds named by a step, or null. With several times in one step, the longest one (the step's wait). */
export function stepSeconds(text: string): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(RANGE)) {
    const unit = UNITS.find((u) => u.re.test(m[3]));
    if (!unit) continue;
    const value = toNumber(m[2] ?? m[1]);
    if (!Number.isFinite(value) || value <= 0) continue;
    const s = Math.round(value * unit.seconds);
    // A step that only says "10 seconds" to stir is still a timer; a 12-hour marinade is too.
    if (s >= 10 && s <= 48 * 3600 && (best == null || s > best)) best = s;
  }
  return best;
}

/** "4:12", "1:05:00". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}
