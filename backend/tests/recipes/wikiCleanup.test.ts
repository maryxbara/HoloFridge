import { describe, expect, test } from '@jest/globals';
import { cleanWikiText, detectWikiArtifacts } from '../../src/utils/wikiCleanup.js';

describe('wikiCleanup', () => {
  test('removes common wiki artifacts', () => {
    const raw = `
== Ingredients ==
* [[Sugar]] (optional)
* {{convert|1|cup|ml}}
<ref>Some ref</ref>
[[Category:Desserts]]
`;

    const artifacts = detectWikiArtifacts(raw);
    expect(artifacts.length).toBeGreaterThan(0);

    const cleaned = cleanWikiText(raw).cleanedText;
    expect(cleaned).not.toMatch(/\[\[/);
    expect(cleaned).not.toMatch(/\{\{/);
    expect(cleaned).not.toMatch(/<ref/i);
    expect(cleaned).not.toMatch(/Category:/i);
    expect(cleaned).not.toMatch(/^==/m);
    expect(cleaned.toLowerCase()).toContain('sugar');
  });
});


