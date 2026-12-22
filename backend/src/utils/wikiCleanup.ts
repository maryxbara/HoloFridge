/**
 * Deterministic wiki markup cleanup utilities (NO AI).
 *
 * Goal: remove MediaWiki artifacts/templates/refs/tables while preserving readable text.
 */

export type WikiArtifact =
  | 'wiki_link'
  | 'template'
  | 'heading'
  | 'ref_tag'
  | 'category_link'
  | 'table'
  | 'file_link'
  | 'external_link'
  | 'html_tag'
  | 'magic_word';

export interface WikiCleanupResult {
  cleanedText: string;
  hadWikiArtifacts: boolean;
  artifactsFound: WikiArtifact[];
}

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

export function detectWikiArtifacts(input: string): WikiArtifact[] {
  const s = input || '';
  const found: WikiArtifact[] = [];

  if (/\[\[[\s\S]*?\]\]/.test(s)) found.push('wiki_link');
  if (/\{\{[\s\S]*?\}\}/.test(s)) found.push('template');
  if (/^={2,6}\s*.+?\s*={2,6}\s*$/m.test(s)) found.push('heading');
  if (/<ref\b[\s\S]*?>[\s\S]*?<\/ref>/i.test(s) || /<ref\b[^>]*\/>/i.test(s)) found.push('ref_tag');
  if (/\[\[\s*Category\s*:[^\]]+\]\]/i.test(s)) found.push('category_link');
  if (/\{\|[\s\S]*?\|\}/.test(s)) found.push('table');
  if (/\[\[\s*(File|Image)\s*:[^\]]+\]\]/i.test(s)) found.push('file_link');
  if (/\[[a-z]+:\/\/[^\s\]]+(?:\s+[^\]]+)?\]/i.test(s)) found.push('external_link');
  if (/<\/?[a-z][^>]*>/i.test(s)) found.push('html_tag');
  if (/__(TOC|NOTOC|NOEDITSECTION|FORCETOC)__/i.test(s)) found.push('magic_word');

  return uniq(found);
}

/**
 * Removes common MediaWiki artifacts while keeping human-readable text.
 * This is intentionally conservative: if parsing fails, it leaves more text rather than less.
 */
export function cleanWikiText(input: string): WikiCleanupResult {
  const original = input || '';
  const artifactsFound = detectWikiArtifacts(original);

  let s = original;

  // Normalize newlines
  s = s.replace(/\r\n/g, '\n');

  // Remove HTML comments
  s = s.replace(/<!--[\s\S]*?-->/g, '');

  // Remove magic words (various underscore patterns)
  s = s.replace(/_{1,2}(TOC|NOTOC|NOEDITSECTION|FORCETOC)_{1,2}/gi, '');

  // Remove <ref>...</ref> and self-closing <ref />
  s = s.replace(/<ref\b[\s\S]*?>[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/<ref\b[^>]*\/>/gi, '');

  // Remove tables {| ... |}
  s = s.replace(/\{\|[\s\S]*?\|\}/g, '');

  // Remove templates {{ ... }} (non-nested first, then repeat to handle shallow nesting)
  for (let i = 0; i < 50; i++) {
    const next = s.replace(/\{\{[^{}]*\}\}/g, '');
    if (next === s) break;
    s = next;
  }

  // Remove category links
  s = s.replace(/\[\[\s*Category\s*:[^\]]+\]\]/gi, '');

  // Remove file/image links entirely
  s = s.replace(/\[\[\s*(File|Image)\s*:[^\]]+\]\]/gi, '');

  // Convert external links: [http://url label] -> label, [http://url] -> ''
  s = s.replace(/\[([a-z]+:\/\/[^\s\]]+)\s+([^\]]+)\]/gi, (_m, _url, label) => label);
  s = s.replace(/\[[a-z]+:\/\/[^\s\]]+\]/gi, '');

  // Convert wiki links: [[link|text]] -> text ; [[link]] -> link
  s = s.replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?\|([^\]]+)\]\]/g, (_m, _link, text) => text);
  s = s.replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?\]\]/g, (_m, link) => link);

  // Remove bold/italic markup
  s = s.replace(/'''+/g, '');
  s = s.replace(/''/g, '');

  // Remove headings lines (== Heading ==)
  s = s.replace(/^={2,6}\s*.+?\s*={2,6}\s*$/gm, '');

  // Remove remaining HTML tags
  s = s.replace(/<\/?[a-z][^>]*>/gi, '');

  // Remove category/cuisine marker pipes like "| Irish cuisine | Vegetarian".
  // Done AFTER templates/refs/links are gone, and scoped to a single line
  // (`[^|\n]`) so it can never eat across newlines and break a template.
  s = s.replace(/^[ \t]*\|[^|\n]+(?:\|[^|\n]+)*[ \t]*$/gm, '');
  s = s.replace(/[ \t]*\|[^|\n]+(?:\|[^|\n]+)*[ \t]*$/gm, '');

  // Strip list markup characters at line start while keeping content
  s = s.replace(/^\s*[\*\#;\:]+\s*/gm, '');

  // Cleanup: collapse whitespace, normalize blank lines
  s = s.replace(/[ \t]+\n/g, '\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  s = s.trim();

  return {
    cleanedText: s,
    hadWikiArtifacts: artifactsFound.length > 0,
    artifactsFound,
  };
}

export function splitNonEmptyLines(input: string): string[] {
  return (input || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
}


