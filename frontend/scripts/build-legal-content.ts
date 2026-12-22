/**
 * Builds src/screens/auth/privacyPolicyContent.ts from the markdown sources in
 * docs/legal. The markdown files are the legal source of truth; this script only
 * reshapes them into the plain-text sections PrivacyPolicyScreen renders.
 *
 * Run: npm run legal:build
 */

import * as fs from 'fs';
import * as path from 'path';

const LANGS = [
  'en', 'lt', 'ua', 'ru', 'pl', 'de', 'ro', 'es', 'it', 'fr', 'pt', 'nl', 'sv', 'da', 'fi',
] as const;

/** Section counts are asserted so a restructured document fails the build instead of silently dropping text. */
const PRIVACY_SECTION_COUNT = 14;
const TERMS_SECTION_COUNT = 17;

/** Rendered with the accent card: the privacy summary and the AI disclaimers. */
const PRIVACY_HIGHLIGHT_INDEXES = new Set([0]);
const TERMS_HIGHLIGHT_INDEXES = new Set([7]);

const BULLET = ' \u2022  ';

const SRC_DIR = path.resolve(__dirname, '../../docs/legal');
const OUT_FILE = path.resolve(__dirname, '../src/screens/auth/privacyPolicyContent.ts');

type DocSection = { title: string; content: string; highlight?: boolean };

type ParsedDoc = {
  title: string;
  lastUpdated: string;
  preamble: string[];
  sections: DocSection[];
};

const stripEmphasis = (line: string): string =>
  line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').trim();

/** Groups consecutive non-blank lines, then flattens them to the plain text the screen renders. */
const renderBlocks = (lines: string[]): string => {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (current.length) blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current);

  let out = '';
  let previous = '';
  for (const block of blocks) {
    const rendered = block
      .map((line) => {
        const bullet = line.match(/^-\s+(.*)$/);
        return bullet ? BULLET + stripEmphasis(bullet[1]) : stripEmphasis(line);
      })
      .join('\n');
    if (out) out += previous.endsWith(':') ? '\n' : '\n\n';
    out += rendered;
    previous = rendered;
  }
  return out;
};

const parseDoc = (file: string): ParsedDoc => {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const firstSection = lines.findIndex((line) => line.startsWith('## '));
  if (firstSection === -1) throw new Error(`${file}: no '## ' sections found`);

  const head = lines.slice(0, firstSection);
  const titleLine = head.find((line) => line.startsWith('# '));
  const updatedLine = head.find((line) => /^\*\*.+\*\*$/.test(line.trim()));
  if (!titleLine) throw new Error(`${file}: missing '# ' title`);
  if (!updatedLine) throw new Error(`${file}: missing bold 'last updated' line`);

  const preambleLines = head.filter((line) => line !== titleLine && line !== updatedLine);
  const preamble = renderBlocks(preambleLines)
    .split('\n\n')
    .map((block) => block.trim())
    .filter(Boolean);

  const titles: string[] = [];
  const bodies: string[][] = [];
  for (let i = firstSection; i < lines.length; i += 1) {
    if (lines[i].startsWith('## ')) {
      titles.push(stripEmphasis(lines[i].slice(3)));
      bodies.push([]);
    } else if (bodies.length) {
      bodies[bodies.length - 1].push(lines[i]);
    }
  }
  const sections: DocSection[] = titles.map((title, index) => ({
    title,
    content: renderBlocks(bodies[index]),
  }));

  return {
    title: stripEmphasis(titleLine.slice(2)),
    lastUpdated: stripEmphasis(updatedLine),
    preamble,
    sections,
  };
};

const s = (value: string) => JSON.stringify(value);

const sectionsLiteral = (docs: Record<string, DocSection[]>): string => {
  const entries = LANGS.map((lang) => {
    const body = docs[lang]
      .map((section) => {
        const highlight = section.highlight ? ' highlight: true,' : '';
        return `    { title: ${s(section.title)},${highlight} content: ${s(section.content)} },`;
      })
      .join('\n');
    return `  ${lang}: [\n${body}\n  ],`;
  });
  return entries.join('\n');
};

const recordLiteral = (values: Record<string, string>): string =>
  LANGS.map((lang) => `  ${lang}: ${s(values[lang])},`).join('\n');

const privacySections: Record<string, DocSection[]> = {};
const termsSections: Record<string, DocSection[]> = {};
const privacyTitles: Record<string, string> = {};
const termsTitles: Record<string, string> = {};
const lastUpdated: Record<string, string> = {};
const privacyPreamble: Record<string, string> = {};
const termsPreamble: Record<string, string> = {};
const termsAgreement: Record<string, string> = {};

for (const lang of LANGS) {
  const privacy = parseDoc(path.join(SRC_DIR, `privacy_${lang}.md`));
  const terms = parseDoc(path.join(SRC_DIR, `terms_${lang}.md`));

  if (privacy.sections.length !== PRIVACY_SECTION_COUNT) {
    throw new Error(`privacy_${lang}.md has ${privacy.sections.length} sections, expected ${PRIVACY_SECTION_COUNT}`);
  }
  if (terms.sections.length !== TERMS_SECTION_COUNT) {
    throw new Error(`terms_${lang}.md has ${terms.sections.length} sections, expected ${TERMS_SECTION_COUNT}`);
  }
  if (privacy.lastUpdated !== terms.lastUpdated) {
    throw new Error(`${lang}: privacy and terms disagree on the last-updated line`);
  }
  // The closing preamble paragraph is the "by using the Service you agree" notice, which the
  // screen shows in its own callout above the sections.
  if (!terms.preamble.length) throw new Error(`terms_${lang}.md has no preamble`);

  privacy.sections.forEach((section, index) => {
    if (PRIVACY_HIGHLIGHT_INDEXES.has(index)) section.highlight = true;
  });
  terms.sections.forEach((section, index) => {
    if (TERMS_HIGHLIGHT_INDEXES.has(index)) section.highlight = true;
  });

  privacySections[lang] = privacy.sections;
  termsSections[lang] = terms.sections;
  privacyTitles[lang] = privacy.title;
  termsTitles[lang] = terms.title;
  lastUpdated[lang] = privacy.lastUpdated;
  privacyPreamble[lang] = privacy.preamble.join('\n\n');
  termsPreamble[lang] = terms.preamble.slice(0, -1).join('\n\n');
  termsAgreement[lang] = terms.preamble[terms.preamble.length - 1];
}

const output = `/**
 * Privacy Policy & Terms of Service copy for every supported language.
 *
 * GENERATED FILE - do not edit by hand.
 * Source: docs/legal/{privacy,terms}_<lang>.md
 * Regenerate: npm run legal:build
 */

export type DocSection = { title: string; content: string; highlight?: boolean };

const PRIVACY_SECTIONS: Record<string, DocSection[]> = {
${sectionsLiteral(privacySections)}
};

const TERMS_SECTIONS: Record<string, DocSection[]> = {
${sectionsLiteral(termsSections)}
};

const PRIVACY_TITLES: Record<string, string> = {
${recordLiteral(privacyTitles)}
};

const TERMS_TITLES: Record<string, string> = {
${recordLiteral(termsTitles)}
};

const LAST_UPDATED: Record<string, string> = {
${recordLiteral(lastUpdated)}
};

const PRIVACY_PREAMBLE: Record<string, string> = {
${recordLiteral(privacyPreamble)}
};

const TERMS_PREAMBLE: Record<string, string> = {
${recordLiteral(termsPreamble)}
};

const TERMS_AGREEMENT: Record<string, string> = {
${recordLiteral(termsAgreement)}
};

const normalizeLang = (lang: string): string => {
  if (lang === 'uk') return 'ua';
  return lang;
};

const pick = <T,>(source: Record<string, T>, lang: string): T =>
  source[normalizeLang(lang)] ?? source.en;

export function getPrivacyPolicySections(lang: string): DocSection[] {
  return pick(PRIVACY_SECTIONS, lang);
}

export function getTermsOfServiceSections(lang: string): DocSection[] {
  return pick(TERMS_SECTIONS, lang);
}

export function getPrivacyPolicyTitle(lang: string): string {
  return pick(PRIVACY_TITLES, lang);
}

export function getTermsOfServiceTitle(lang: string): string {
  return pick(TERMS_TITLES, lang);
}

export function getLegalLastUpdated(lang: string): string {
  return pick(LAST_UPDATED, lang);
}

export function getPrivacyPolicyPreamble(lang: string): string {
  return pick(PRIVACY_PREAMBLE, lang);
}

export function getTermsOfServicePreamble(lang: string): string {
  return pick(TERMS_PREAMBLE, lang);
}

export function getTermsOfServiceAgreement(lang: string): string {
  return pick(TERMS_AGREEMENT, lang);
}
`;

fs.writeFileSync(OUT_FILE, output, 'utf8');
console.log(`Wrote ${OUT_FILE} (${LANGS.length} languages, ${(output.length / 1024).toFixed(0)} KB)`);
