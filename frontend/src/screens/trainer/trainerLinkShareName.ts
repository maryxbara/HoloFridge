/** Profile name Holo may show on connect and send to LEGRAM — never an email. */
export function trainerLinkShareName(fullName: string | null | undefined): string {
  const raw = (fullName ?? '').trim();
  if (!raw || raw.toLowerCase() === 'user' || raw.includes('@')) return '';
  return raw;
}
