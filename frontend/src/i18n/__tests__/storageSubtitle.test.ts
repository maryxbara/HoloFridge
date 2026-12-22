/**
 * The Inventory hero subtitle is one whole sentence per storage, so a tab
 * label's soft line break ("Моро-\nзильник") or the wrong case and gender
 * («У вашому коморі») cannot come back.
 */
import i18n from '@/i18n';

const STORAGES = ['fridge', 'freezer', 'pantry', 'longTerm'] as const;
const LOCALES = ['en', 'ua', 'ru', 'pl', 'lt', 'de', 'nl', 'fr', 'fi', 'da', 'sv', 'it', 'pt', 'es', 'ro'];

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it('every language has a whole sentence for each storage, with no placeholder or line break', async () => {
  for (const lng of LOCALES) {
    for (const storage of STORAGES) {
      const key = `home.hero.inStorageBy.${storage}`;
      expect({ lng, storage, exists: i18n.exists(key, { lng, fallbackLng: false }) }).toEqual({ lng, storage, exists: true });
      expect(i18n.t(key, { lng })).not.toMatch(/\{\{|\n/);
    }
  }
});

it('Ukrainian agrees in case and gender', async () => {
  await i18n.changeLanguage('ua');
  expect(STORAGES.map((s) => i18n.t(`home.hero.inStorageBy.${s}`))).toEqual(['У твоєму холодильнику', 'У твоєму морозильнику', 'У твоїй коморі', 'На тривалому зберіганні']);
});
