/**
 * Product name translation outside of React.
 *
 * The product dictionary is frontend-only, so the server can only echo the name
 * the user stored — "Яйця курячі" where the rest of the app shows "Chicken".
 * These two functions are what makes a chat answer read in one language.
 *
 * The dictionary and the detection engine are both stubbed: what belongs to this
 * module is the ORDER it tries lookups in and how it rewrites a sentence, not
 * whether the real catalog happens to contain a given product today.
 *
 * `translateProductNamesIn` is covered here alongside its sibling because the
 * longest-first and regex-safety behaviour lives in it, not in the single-name
 * entry point.
 */

jest.mock('@/i18n', () => ({
  __esModule: true,
  default: { t: jest.fn() },
}));

jest.mock('@/utils/productDetection', () => ({
  getCanonicalProductKey: jest.fn(() => null),
  isStorageQualifierKey: (key: string | null) => key === 'frozen' || key === 'canned',
}));

import i18n from '@/i18n';
import { getCanonicalProductKey } from '@/utils/productDetection';
import {
  translateProductName,
  translateProductNameSegments,
  translateProductNamesIn,
} from '../productNameTranslation';

/** Keys are what normalizeToKey() produces: lowercased, stripped to a-z0-9. */
const DICTIONARY: Record<string, string> = {
  'products.chicken': 'Курка',
  'products.chickenbreast': 'Куряча грудка',
  'products.cream': 'Вершки',
  'products.creamcheese': 'Крем-сир',
  'products.cream30': 'Вершки 30%',
  'products.milk2': 'Молоко 2%',
  'products.chickeneggs': 'Курячі яйця',
};

const mockT = i18n.t as jest.Mock;
const mockCanonicalKey = getCanonicalProductKey as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockT.mockImplementation((key: string, options?: { defaultValue?: string }) =>
    DICTIONARY[key] ?? options?.defaultValue ?? key
  );
  mockCanonicalKey.mockReturnValue(null);
});

describe('translateProductName', () => {
  it('translates a name the dictionary knows', () => {
    expect(translateProductName('Chicken')).toBe('Курка');
  });

  it('leaves a name the dictionary does not know exactly as stored', () => {
    // Anything else would quietly rename the user's own item.
    expect(translateProductName('Ugli fruit')).toBe('Ugli fruit');
  });

  it('ignores case and punctuation when looking a name up', () => {
    expect(translateProductName('CHICKEN')).toBe('Курка');
    expect(translateProductName('  chicken!  ')).toBe('Курка');
  });

  it('translates a compound name', () => {
    expect(translateProductName('Chicken Breast')).toBe('Куряча грудка');
  });

  it('falls back to the detection engine when the direct lookup misses', () => {
    // The engine covers every locale's translations, catalog synonyms and
    // branded-product extraction, so it resolves names the key never would.
    mockCanonicalKey.mockReturnValue('chicken');

    expect(translateProductName('Куриця свіжа')).toBe('Курка');
    expect(mockCanonicalKey).toHaveBeenCalledWith('Куриця свіжа');
  });

  it('keeps the name when even the engine has no answer', () => {
    mockCanonicalKey.mockReturnValue('somethingUnknown');

    expect(translateProductName('Куриця свіжа')).toBe('Куриця свіжа');
  });

  it('does not consult the engine for a name it already resolved', () => {
    translateProductName('Chicken');

    expect(mockCanonicalKey).not.toHaveBeenCalled();
  });

  it('never shortens a name to a bare storage qualifier', () => {
    // The engine knows "frozen" as a word; a list of frozen products must not
    // come back as eight items all called "Frozen".
    mockCanonicalKey.mockReturnValue('frozen');

    expect(translateProductName('Frozen Mango')).toBe('Frozen Mango');
    expect(translateProductName('Frozen fruits mix pack')).toBe('Frozen fruits mix pack');
  });

  it('keeps a name that is already in the UI language when the engine only matched part of it', () => {
    // "Chicken Thighs" resolving to `chicken` must not display as "Chicken".
    mockT.mockImplementation((key: string, options?: { defaultValue?: string }) =>
      key === 'products.chicken' ? 'Chicken' : options?.defaultValue ?? key
    );
    mockCanonicalKey.mockReturnValue('chicken');

    expect(translateProductName('Chicken Thighs')).toBe('Chicken Thighs');
    expect(translateProductName('Frozen Chicken Fillets')).toBe('Frozen Chicken Fillets');
  });

  it('returns an empty name untouched', () => {
    expect(translateProductName('')).toBe('');
  });
});

describe('translateProductNameSegments', () => {
  it('translates the parts of a catalog title the dictionary knows', () => {
    expect(translateProductNameSegments('Chicken, Rockstar')).toBe('Курка, Rockstar');
  });

  it('resolves the whole name before it considers splitting it', () => {
    // "Cream, 30%" is one product, not a product beside a qualifier.
    expect(translateProductNameSegments('Cream, 30%')).toBe('Вершки 30%');
  });

  it('leaves a title alone when no part of it is a known product', () => {
    expect(translateProductNameSegments('Kit Kat, Wafer Bar')).toBe('Kit Kat, Wafer Bar');
  });

  it('translates every segment it recognises', () => {
    expect(translateProductNameSegments('Chicken, Cream')).toBe('Курка, Вершки');
  });

  it('ignores empty segments left by stray punctuation', () => {
    expect(translateProductNameSegments('Chicken, , Cream')).toBe('Курка, Вершки');
  });

  it('returns an empty name untouched', () => {
    expect(translateProductNameSegments('')).toBe('');
  });
});

describe('translateProductNamesIn', () => {
  it('replaces a stored name inside a server-generated sentence', () => {
    expect(translateProductNamesIn('1 item is expiring soon: Chicken (1d).', ['Chicken'])).toBe(
      '1 item is expiring soon: Курка (1d).'
    );
  });

  it('resolves a stored name through the engine mid-sentence', () => {
    // The case this module exists for: the server echoes the name the user
    // stored, so an expiry sentence arrives half in the wrong language.
    mockCanonicalKey.mockImplementation((name: string) =>
      name.toLowerCase().includes('яйця') ? 'chickeneggs' : null
    );

    expect(
      translateProductNamesIn('1 item is expiring soon: Яйця курячі (1d).', ['Яйця курячі'])
    ).toBe('1 item is expiring soon: Курячі яйця (1d).');
  });

  it('replaces every occurrence, not just the first', () => {
    expect(translateProductNamesIn('Chicken, then more Chicken', ['Chicken'])).toBe(
      'Курка, then more Курка'
    );
  });

  it('substitutes the longest name first so a shorter one cannot break it', () => {
    // Shortest-first would turn "Cream cheese" into "Вершки cheese" and leave a
    // half-translated sentence behind.
    expect(translateProductNamesIn('Cream cheese and Cream', ['Cream', 'Cream cheese'])).toBe(
      'Крем-сир and Вершки'
    );
  });

  it('handles a name whose characters mean something to a regex', () => {
    expect(
      translateProductNamesIn('I bought Cream (30%) today.', ['Cream (30%)'])
    ).toBe('I bought Вершки 30% today.');
  });

  it('does not throw on a name that is not a valid regex on its own', () => {
    // new RegExp('Milk [2%') is an unterminated character class: without escaping
    // this throws and takes the whole chat message down with it.
    expect(() => translateProductNamesIn('Milk [2% is fine', ['Milk [2%'])).not.toThrow();
    expect(translateProductNamesIn('Milk [2% is fine', ['Milk [2%'])).toBe('Молоко 2% is fine');
  });

  it('combines longest-first with regex-special names', () => {
    expect(
      translateProductNamesIn('Cream (30%) is thicker than Cream', ['Cream', 'Cream (30%)'])
    ).toBe('Вершки 30% is thicker than Вершки');
  });

  it('leaves the sentence alone when it knows none of the names', () => {
    const sentence = '1 item is expiring soon: Ugli fruit (1d).';

    expect(translateProductNamesIn(sentence, ['Ugli fruit'])).toBe(sentence);
  });

  it('survives an empty sentence or an empty name list', () => {
    expect(translateProductNamesIn('', ['Chicken'])).toBe('');
    expect(translateProductNamesIn('Chicken', [])).toBe('Chicken');
    expect(translateProductNamesIn('Chicken', ['', 'Chicken'])).toBe('Курка');
  });

  it('does not care if the caller repeats a name', () => {
    expect(translateProductNamesIn('Chicken', ['Chicken', 'Chicken'])).toBe('Курка');
  });
});
