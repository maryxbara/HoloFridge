/**
 * Builds targets/clip/Storage.json for the App Clip (27 Nov 2026): the Holo storage guide
 * (STORAGE_GUIDE + PRODUCT_SHELF_LIFE) in all 15 app languages, worded exactly as the chat's
 * storage answer. Run after changing the guide:  npx jest src/holo/freeChat/__tests__/clipStorage
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/services/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) }, from: () => ({}) } }));
import fs from 'fs';
import path from 'path';
import i18next from 'i18next';
import { STORAGE_GUIDE, storageTipForKey } from '@/holo/freeChat/storageGuide';
import { storageSentence } from '@/holo/freeChat/answers';

const LANGS = ['en', 'ua', 'ru', 'lt', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'da', 'fi', 'ro'];
const NS = 'holoFreeChat.v2.storage';

async function main() {
  const resources: Record<string, { translation: unknown }> = {};
  for (const l of LANGS) resources[l === 'ua' ? 'uk' : l] = { translation: JSON.parse(fs.readFileSync(path.join(__dirname, '../../../i18n/locales', `${l}.json`), 'utf8')) };
  await i18next.init({ resources, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
  const out: Record<string, unknown> = {};
  for (const l of LANGS) {
    // 'ua' is the app's code; plural rules need the ISO 'uk'.
    const t = i18next.getFixedT(l === 'ua' ? 'uk' : l);
    const items = Object.keys(STORAGE_GUIDE).map((key) => {
      const tip = storageTipForKey(key);
      return {
        key,
        name: t(`products.${key}`, { defaultValue: key }),
        sentence: storageSentence(tip, t as any),
        row: t(`${NS}.row`, { place: t(`${NS}.place.${tip.place}`), condition: t(`${NS}.condition.${tip.condition}`) }),
      };
    });
    out[l === 'ua' ? 'uk' : l] = { prompt: t(`${NS}.prompt`), unknown: t(`${NS}.unknown`), source: t(`${NS}.note`), items };
  }
  fs.writeFileSync(path.join(__dirname, '../../../../targets/clip/Storage.json'), JSON.stringify(out));
  console.log('ok', Object.keys(out).length, (out.en as any).items.length);
}
it('builds the App Clip storage guide', async () => { await main(); });
