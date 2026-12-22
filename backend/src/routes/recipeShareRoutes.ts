/**
 * Public recipe pages (Dec 2026, Mariia): any recipe from the Holo Fridge
 * library can be shared by link — Messages, WhatsApp, Telegram, Instagram.
 *
 *   GET /r/:id?lang=pl                 → the recipe page, light or dark as the
 *                                        reader's phone is set, in the
 *                                        holofridge.com style, with a share sheet
 *   GET /r/:id/og.png?lang=&theme=     → the link preview messengers show
 *   GET /r/:id/post.png | story.png    → Instagram post (4:5) and story (9:16)
 *
 * Only library recipes (the shared base). A user's own recipe is never served
 * here: the library lookup does not see user rows.
 */
import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { recipeLibraryController } from '../controllers/recipeLibraryController.js';
import { renderShareCard, type CardKind, type CardTheme } from '../services/recipeShareCards.js';

const router = Router();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const SITE = 'https://holofridge.com';

type L = {
  eyebrow: string; ingredients: string; steps: string; min: string; servings: string; serv: string; kcal: string; protein: string; proteinWord: string; carbs: string; fat: string;
  open: string; get: string; foot: string; missing: string; per: string; band: string; bandSub: string; time: string;
  share: string; copy: string; copied: string; saveImage: string; story: string; post: string; more: string; messages: string; email: string; anyone: string;
  tap: string; tapSub: string; tonight: string; stepsN: string; calm: string; calmNoTime: string; note: string; noteText: string; tick: string; cook: string;
  fewer: string; moreServ: string; close: string; navRecipes: string; navHow: string; navTrainers: string;
};
const LABELS: Record<string, L> = {
  en: {
    eyebrow: 'Recipe · Holo Fridge', ingredients: 'Ingredients', steps: 'Method', min: 'min', servings: 'servings', serv: 'serv.', kcal: 'kcal', protein: 'g protein', proteinWord: 'Protein', carbs: 'Carbs', fat: 'Fat',
    open: 'Open in Holo Fridge', get: 'Get Holo Fridge', foot: 'Cook from what is already in your fridge.', missing: 'This recipe is not available.', per: 'per serving',
    band: 'Not just a fridge app.', bandSub: 'Calm meals, a fridge that knows itself, and less food thrown away.', time: 'Time',
    share: 'Share recipe', copy: 'Copy link', copied: 'Copied', saveImage: 'Save image', story: 'Story', post: 'Post', more: 'More', messages: 'Messages', email: 'Email',
    anyone: 'Anyone with the link can open the recipe. No Holo Fridge account needed.', tap: 'Tap the link for the full recipe', tapSub: "Ingredients, steps and what's already in your fridge.",
    tonight: "Tonight's recipe", stepsN: '{n} steps', calm: 'Calm, in {n} minutes.', calmNoTime: 'Calm, step by step.', note: "Holo's note",
    noteText: "Cook it from what's already in your fridge — Holo checks for you.", tick: 'In Holo Fridge, Holo ticks what you already have.', cook: 'Cook step by step in Holo Fridge',
    fewer: 'Fewer servings', moreServ: 'More servings', close: 'Close', navRecipes: 'Recipes', navHow: 'How it works', navTrainers: 'For trainers',
  },
  uk: {
    eyebrow: 'Рецепт · Holo Fridge', ingredients: 'Інгредієнти', steps: 'Приготування', min: 'хв', servings: 'порції', serv: 'порц.', kcal: 'ккал', protein: 'г білка', proteinWord: 'Білки', carbs: 'Вуглеводи', fat: 'Жири',
    open: 'Відкрити в Holo Fridge', get: 'Завантажити Holo Fridge', foot: 'Готуйте з того, що вже є у вашому холодильнику.', missing: 'Цей рецепт недоступний.', per: 'на порцію',
    band: 'Не просто застосунок для холодильника.', bandSub: 'Спокійне харчування, холодильник під контролем і менше викинутої їжі.', time: 'Час',
    share: 'Поділитися рецептом', copy: 'Скопіювати посилання', copied: 'Скопійовано', saveImage: 'Зберегти зображення', story: 'Сторіз', post: 'Пост', more: 'Ще', messages: 'Повідомлення', email: 'Пошта',
    anyone: 'Рецепт відкриється будь-кому з посиланням. Акаунт Holo Fridge не потрібен.', tap: 'Повний рецепт — за посиланням', tapSub: 'Інгредієнти, кроки і те, що вже є у вашому холодильнику.',
    tonight: 'Рецепт на вечір', stepsN: 'Кроків: {n}', calm: 'Спокійно, за {n} хв.', calmNoTime: 'Спокійно, крок за кроком.', note: 'Нотатка Holo',
    noteText: 'Готуйте з того, що вже є в холодильнику — Holo перевірить за вас.', tick: 'У Holo Fridge Holo позначає те, що у вас уже є.', cook: 'Готувати крок за кроком у Holo Fridge',
    fewer: 'Менше порцій', moreServ: 'Більше порцій', close: 'Закрити', navRecipes: 'Рецепти', navHow: 'Як це працює', navTrainers: 'Для тренерів',
  },
  pl: {
    eyebrow: 'Przepis · Holo Fridge', ingredients: 'Składniki', steps: 'Przygotowanie', min: 'min', servings: 'porcje', serv: 'porc.', kcal: 'kcal', protein: 'g białka', proteinWord: 'Białko', carbs: 'Węglowodany', fat: 'Tłuszcz',
    open: 'Otwórz w Holo Fridge', get: 'Pobierz Holo Fridge', foot: 'Gotuj z tego, co już masz w lodówce.', missing: 'Ten przepis jest niedostępny.', per: 'na porcję',
    band: 'Nie tylko aplikacja do lodówki.', bandSub: 'Spokojne posiłki, lodówka pod kontrolą i mniej wyrzuconego jedzenia.', time: 'Czas',
    share: 'Udostępnij przepis', copy: 'Kopiuj link', copied: 'Skopiowano', saveImage: 'Zapisz obraz', story: 'Relacja', post: 'Post', more: 'Więcej', messages: 'Wiadomości', email: 'E-mail',
    anyone: 'Każdy z linkiem otworzy przepis. Konto Holo Fridge nie jest potrzebne.', tap: 'Pełny przepis pod linkiem', tapSub: 'Składniki, kroki i to, co już masz w lodówce.',
    tonight: 'Przepis na dziś', stepsN: 'Kroki: {n}', calm: 'Spokojnie, w {n} minut.', calmNoTime: 'Spokojnie, krok po kroku.', note: 'Notatka Holo',
    noteText: 'Gotuj z tego, co już jest w lodówce — Holo sprawdzi to za Ciebie.', tick: 'W Holo Fridge Holo zaznacza to, co już masz.', cook: 'Gotuj krok po kroku w Holo Fridge',
    fewer: 'Mniej porcji', moreServ: 'Więcej porcji', close: 'Zamknij', navRecipes: 'Przepisy', navHow: 'Jak to działa', navTrainers: 'Dla trenerów',
  },
  lt: {
    eyebrow: 'Receptas · Holo Fridge', ingredients: 'Ingredientai', steps: 'Gaminimas', min: 'min', servings: 'porcijos', serv: 'porc.', kcal: 'kcal', protein: 'g baltymų', proteinWord: 'Baltymai', carbs: 'Angliavandeniai', fat: 'Riebalai',
    open: 'Atidaryti Holo Fridge', get: 'Atsisiųsti Holo Fridge', foot: 'Gaminkite iš to, kas jau yra šaldytuve.', missing: 'Šis receptas nepasiekiamas.', per: 'porcijai',
    band: 'Ne tik šaldytuvo programėlė.', bandSub: 'Ramūs patiekalai, šaldytuvas po kontrole ir mažiau išmesto maisto.', time: 'Laikas',
    share: 'Dalintis receptu', copy: 'Kopijuoti nuorodą', copied: 'Nukopijuota', saveImage: 'Išsaugoti vaizdą', story: 'Istorija', post: 'Įrašas', more: 'Daugiau', messages: 'Žinutės', email: 'El. paštas',
    anyone: 'Receptą atidarys kiekvienas, turintis nuorodą. Holo Fridge paskyros nereikia.', tap: 'Visas receptas — nuorodoje', tapSub: 'Ingredientai, žingsniai ir tai, kas jau yra šaldytuve.',
    tonight: 'Šio vakaro receptas', stepsN: 'Žingsnių: {n}', calm: 'Ramiai, per {n} min.', calmNoTime: 'Ramiai, žingsnis po žingsnio.', note: 'Holo pastaba',
    noteText: 'Gaminkite iš to, kas jau yra šaldytuve — Holo patikrins už jus.', tick: 'Holo Fridge programėlėje Holo pažymi, ką jau turite.', cook: 'Gaminti žingsnis po žingsnio Holo Fridge',
    fewer: 'Mažiau porcijų', moreServ: 'Daugiau porcijų', close: 'Uždaryti', navRecipes: 'Receptai', navHow: 'Kaip tai veikia', navTrainers: 'Treneriams',
  },
  ru: {
    eyebrow: 'Рецепт · Holo Fridge', ingredients: 'Ингредиенты', steps: 'Приготовление', min: 'мин', servings: 'порции', serv: 'порц.', kcal: 'ккал', protein: 'г белка', proteinWord: 'Белки', carbs: 'Углеводы', fat: 'Жиры',
    open: 'Открыть в Holo Fridge', get: 'Скачать Holo Fridge', foot: 'Готовьте из того, что уже есть в холодильнике.', missing: 'Этот рецепт недоступен.', per: 'на порцию',
    band: 'Не просто приложение для холодильника.', bandSub: 'Спокойное питание, холодильник под контролем и меньше выброшенной еды.', time: 'Время',
    share: 'Поделиться рецептом', copy: 'Скопировать ссылку', copied: 'Скопировано', saveImage: 'Сохранить изображение', story: 'Сторис', post: 'Пост', more: 'Ещё', messages: 'Сообщения', email: 'Почта',
    anyone: 'Рецепт откроется любому, у кого есть ссылка. Аккаунт Holo Fridge не нужен.', tap: 'Полный рецепт — по ссылке', tapSub: 'Ингредиенты, шаги и то, что уже есть в вашем холодильнике.',
    tonight: 'Рецепт на вечер', stepsN: 'Шагов: {n}', calm: 'Спокойно, за {n} мин.', calmNoTime: 'Спокойно, шаг за шагом.', note: 'Заметка Holo',
    noteText: 'Готовьте из того, что уже есть в холодильнике — Holo проверит за вас.', tick: 'В Holo Fridge Holo отмечает то, что у вас уже есть.', cook: 'Готовить шаг за шагом в Holo Fridge',
    fewer: 'Меньше порций', moreServ: 'Больше порций', close: 'Закрыть', navRecipes: 'Рецепты', navHow: 'Как это работает', navTrainers: 'Для тренеров',
  },
  de: {
    eyebrow: 'Rezept · Holo Fridge', ingredients: 'Zutaten', steps: 'Zubereitung', min: 'Min.', servings: 'Portionen', serv: 'Port.', kcal: 'kcal', protein: 'g Eiweiß', proteinWord: 'Eiweiß', carbs: 'Kohlenhydrate', fat: 'Fett',
    open: 'In Holo Fridge öffnen', get: 'Holo Fridge laden', foot: 'Koche mit dem, was schon im Kühlschrank ist.', missing: 'Dieses Rezept ist nicht verfügbar.', per: 'pro Portion',
    band: 'Nicht nur eine Kühlschrank-App.', bandSub: 'Ruhige Mahlzeiten, ein Kühlschrank im Griff und weniger Verschwendung.', time: 'Zeit',
    share: 'Rezept teilen', copy: 'Link kopieren', copied: 'Kopiert', saveImage: 'Bild speichern', story: 'Story', post: 'Beitrag', more: 'Mehr', messages: 'Nachrichten', email: 'E-Mail',
    anyone: 'Jeder mit dem Link kann das Rezept öffnen. Kein Holo-Fridge-Konto nötig.', tap: 'Das ganze Rezept im Link', tapSub: 'Zutaten, Schritte und was schon im Kühlschrank ist.',
    tonight: 'Rezept für heute Abend', stepsN: '{n} Schritte', calm: 'Ganz ruhig, in {n} Minuten.', calmNoTime: 'Ganz ruhig, Schritt für Schritt.', note: 'Holos Notiz',
    noteText: 'Koche mit dem, was schon im Kühlschrank ist — Holo prüft es für dich.', tick: 'In Holo Fridge hakt Holo ab, was du schon hast.', cook: 'Schritt für Schritt in Holo Fridge kochen',
    fewer: 'Weniger Portionen', moreServ: 'Mehr Portionen', close: 'Schließen', navRecipes: 'Rezepte', navHow: 'So funktioniert’s', navTrainers: 'Für Trainer',
  },
};
const labelsFor = (lang: string) => LABELS[lang === 'ua' ? 'uk' : lang] ?? LABELS.en!;
const fill = (s: string, n: number | string) => s.replace('{n}', String(n));

/** Runs the library handler and keeps its JSON, so the page shows exactly what the app shows. */
async function loadRecipe(req: Request, id: string, lang: string): Promise<Record<string, any> | null> {
  let out: { status: number; body: any } = { status: 200, body: null };
  const fake = {
    status(code: number) { out.status = code; return fake; },
    json(body: unknown) { out.body = body; return fake; },
    setHeader() { return fake; },
  } as unknown as Response;
  const fakeReq = { params: { id }, query: { lang }, headers: req.headers, user: undefined } as unknown as Request;
  await (recipeLibraryController.getRecipeById as (r: Request, s: Response) => Promise<unknown>)(fakeReq, fake);
  return out.status === 200 && out.body?.success ? out.body.data : null;
}

const originOf = (req: Request) => `${String(req.get('x-forwarded-proto') ?? req.protocol).split(',')[0]}://${req.get('host')}`;
const langOf = (req: Request) => String(req.query.lang ?? 'en').slice(0, 5).toLowerCase().replace(/[^a-z-]/g, '') || 'en';

function imageOf(r: Record<string, any> | null, origin: string): string {
  const raw = r?.image_url ? String(r.image_url) : '';
  const cdn = (process.env.IMAGE_CDN_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
  return !raw ? '' : /^https?:\/\//.test(raw) ? raw.replace(/ /g, '%20') : raw.startsWith('/storage/') && cdn ? `${cdn}${raw}` : raw.startsWith('/') ? `${origin}${raw}` : raw;
}
const per = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : null);
const minutesOf = (r: Record<string, any>) => r.meta?.totalTimeMin || (r.prep_time || 0) + (r.cook_time || 0) || null;

/* ── Images ────────────────────────────────────────────────────────────── */

router.get('/:id/:kind.png', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  const kind = String(req.params.kind ?? '') as CardKind;
  if (!UUID.test(id) || !['og', 'post', 'story'].includes(kind)) { res.status(404).end(); return; }
  const theme: CardTheme = req.query.theme === 'dark' ? 'dark' : 'light';
  const lang = langOf(req);
  const L = labelsFor(lang);
  const r = await loadRecipe(req, id, lang).catch(() => null);
  if (!r) { res.status(404).end(); return; }
  try {
    const png = await renderShareCard(kind, theme, { title: String(r.title ?? ''), image: imageOf(r, originOf(req)) || null, minutes: minutesOf(r), kcal: per(r.calories), protein: per(r.protein) }, L);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (req.query.download === '1') res.setHeader('Content-Disposition', `attachment; filename="holo-fridge-${kind}-${id.slice(0, 8)}.png"`);
    res.end(png);
  } catch (e) {
    console.error('[recipeShare] card', (e as Error).message);
    res.status(500).end();
  }
});

/* ── The page ──────────────────────────────────────────────────────────── */

router.get('/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  const lang = langOf(req);
  const L = labelsFor(lang);
  const nonce = randomBytes(16).toString('base64');
  res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src https: data:; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
  res.setHeader('Cache-Control', 'public, max-age=600');
  const recipe = UUID.test(id) ? await loadRecipe(req, id, lang).catch(() => null) : null;
  const origin = originOf(req);
  const store = process.env.HOLO_STORE_URL || SITE;
  res.status(recipe ? 200 : 404).type('html').send(page(L, recipe, origin, store, id, lang, nonce));
});

const ICON = {
  arrow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  share: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5"/></svg>',
  play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  apple: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.2-2.8.8-3.5.8-.7 0-1.9-.8-3.1-.8-1.6 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.4-1-2.4-3.7zM14.1 5.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/></svg>',
  gp: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 2.8v18.4c0 .4.4.6.8.4L20 12.9c.4-.2.4-.7 0-.9L4.8 2.4c-.4-.2-.8 0-.8.4z"/></svg>',
  tick: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
  ig: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".9" fill="currentColor"/></svg>',
  img: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M4 15l4-4 4 4 3-3 5 5"/></svg>',
  wa: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/></svg>',
  tg: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M21 4 3 11l6 2 2 6 3-4 5 4z"/></svg>',
  fb: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z"/></svg>',
  tt: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M14 3v11a3 3 0 1 1-3-3M14 3c.5 3 2.5 4.5 5 4.5"/></svg>',
  sms: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  more: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>',
  link: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  dl: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  x: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

const CSS = `
:root{--tq:#1fb5a8;--tq2:#5fe0d3;--ink:#16191b;--mute:#5d686b;--faint:#66727a;--kick:#167f76;--line:rgba(22,25,27,.08);
--glass:linear-gradient(135deg,rgba(255,255,255,.72),rgba(255,255,255,.38));--glass-bd:rgba(255,255,255,.85);--glass-sh:0 1px 0 rgba(255,255,255,.9) inset,0 30px 60px -22px rgba(16,60,56,.35),0 8px 20px -10px rgba(16,60,56,.18);
--tile:linear-gradient(145deg,#fff,#e6f6f3);--tile-bd:rgba(31,181,168,.25);--btn:#1d2022;--btn-ink:#fff;--soft:rgba(31,181,168,.1);--ring:rgba(22,25,27,.06);
--bg:radial-gradient(1100px 700px at 88% -10%,rgba(166,245,232,.45),transparent 60%),radial-gradient(900px 600px at -10% 30%,rgba(166,245,232,.18),transparent 60%),linear-gradient(180deg,#f8fcff 0%,#ecf5f7 50%,#f5f7fa 100%);--base:#ecf5f7;
--sheet:linear-gradient(180deg,rgba(248,252,255,.97),rgba(236,245,247,.99))}
@media (prefers-color-scheme:dark){:root{--tq:#3fd6c8;--tq2:#a6f5e8;--ink:#f3f4f2;--mute:#9ba5a4;--faint:#8a9594;--kick:#3fd6c8;--line:rgba(255,255,255,.09);
--glass:linear-gradient(135deg,rgba(255,255,255,.11),rgba(255,255,255,.03));--glass-bd:rgba(255,255,255,.12);--glass-sh:0 1px 0 rgba(255,255,255,.12) inset,0 30px 60px -18px rgba(0,0,0,.85),0 0 40px -12px rgba(63,214,200,.22);
--tile:linear-gradient(145deg,rgba(63,214,200,.22),rgba(63,214,200,.06));--tile-bd:rgba(63,214,200,.35);--btn:#f3f4f2;--btn-ink:#0a0a0a;--soft:rgba(63,214,200,.14);--ring:rgba(255,255,255,.08);
--bg:radial-gradient(900px 700px at 86% 0%,rgba(168,148,62,.34),transparent 62%),radial-gradient(900px 800px at 0% 72%,rgba(22,92,88,.40),transparent 64%),linear-gradient(180deg,#000 0%,#050706 50%,#000 100%);--base:#030505;
--sheet:linear-gradient(180deg,rgba(20,24,24,.96),rgba(5,7,7,.99))}}
*{box-sizing:border-box}html{background:var(--base)}html,body{margin:0;overflow-x:clip}
body{font-family:Inter,-apple-system,'SF Pro Text',system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
body::before{content:"";position:fixed;left:0;top:0;width:100%;height:100lvh;z-index:-1;background:var(--bg)}
a{color:inherit;text-decoration:none}button{font:inherit;color:inherit;cursor:pointer}
.kick{display:flex;align-items:center;gap:14px;font-size:11.5px;font-weight:600;letter-spacing:.36em;text-transform:uppercase;color:var(--kick)}
.kick::before{content:"";width:34px;height:1px;background:currentColor;opacity:.7}
.grad{background:linear-gradient(100deg,#5fe0d3 10%,#a6f5e8 90%);-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:500}
.gradd{background:linear-gradient(100deg,var(--tq) 10%,var(--tq2) 90%);-webkit-background-clip:text;background-clip:text;color:transparent}
.glass{background:var(--glass);border:1px solid var(--glass-bd);box-shadow:var(--glass-sh);-webkit-backdrop-filter:blur(26px) saturate(170%);backdrop-filter:blur(26px) saturate(170%)}
.dglass{background:linear-gradient(135deg,rgba(255,255,255,.16),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.22);-webkit-backdrop-filter:blur(24px) saturate(160%);backdrop-filter:blur(24px) saturate(160%)}
.sh{position:relative;overflow:hidden}.sh::after{content:"";position:absolute;top:0;bottom:0;left:0;width:30%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.18),transparent);animation:sw 7s ease-in-out infinite;pointer-events:none}
@keyframes fl{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}@keyframes kb{from{transform:scale(1.03)}to{transform:scale(1.11)}}
@keyframes sw{0%,62%{transform:translateX(-140%)}100%{transform:translateX(460%)}}@keyframes rise{from{opacity:0;transform:translateY(18px)}}@keyframes draw{from{stroke-dasharray:0 1000}}@keyframes gl{0%,100%{opacity:.72}50%{opacity:1}}
.fl{animation:fl 6.5s ease-in-out infinite}.fl2{animation:fl 7.5s ease-in-out -3s infinite}.kb{animation:kb 22s ease-in-out infinite alternate}.rise{animation:rise 1s cubic-bezier(.22,1,.36,1)}.draw{animation:draw 1.8s cubic-bezier(.22,1,.36,1)}
.hero{position:relative;min-height:min(900px,100svh);overflow:hidden;background:#0b1211;color:#fff;display:flex;flex-direction:column}
.hero>img.ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero .shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,9,9,.88) 0%,rgba(4,9,9,.62) 38%,rgba(4,9,9,.05) 70%),linear-gradient(0deg,rgba(4,9,9,.85) 0%,transparent 45%)}
.hero .aura{position:absolute;left:-120px;bottom:-200px;width:760px;height:760px;border-radius:50%;background:radial-gradient(circle,rgba(63,214,200,.28),transparent 65%);animation:gl 6s ease-in-out infinite}
.nav{position:sticky;top:0;z-index:30;display:flex;justify-content:center;padding:18px 24px 0}
.pill{width:100%;max-width:1248px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:7px 7px 7px 16px;border-radius:999px}
.logo{display:block;width:104px;height:42px;object-fit:contain}
.navl{display:flex;gap:34px;font-size:14px;color:rgba(255,255,255,.92)}
.get{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 20px;border-radius:999px;background:#fff;color:#16191b;font-size:14px;font-weight:500}
.hin{position:relative;flex:1;width:100%;max-width:1248px;margin:0 auto;padding:0 24px 96px;display:flex;align-items:flex-end;justify-content:space-between;gap:40px}
.htext{max-width:720px}
h1{margin:26px 0 0;font-size:clamp(44px,6.2vw,88px);line-height:.98;letter-spacing:-.045em;font-weight:600}
.lead{margin:24px 0 0;font-size:19px;line-height:1.55;color:rgba(255,255,255,.75);max-width:540px}
.stats{display:flex;margin-top:36px;font-size:12px;letter-spacing:.24em;text-transform:uppercase;color:rgba(255,255,255,.62)}
.stats>div{padding:0 26px;border-left:1px solid rgba(255,255,255,.18)}.stats>div:first-child{padding-left:0;border:0}
.stats b{display:block;font-size:34px;letter-spacing:-.03em;font-weight:600;color:#fff;text-transform:none}
.ctas{display:flex;flex-wrap:wrap;gap:12px;margin-top:40px}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:10px;height:58px;padding:0 28px;border-radius:999px;font-size:15.5px;font-weight:500;border:0;transition:transform .3s,box-shadow .3s}
.cta:hover{transform:translateY(-2px)}.cta.w{background:#fff;color:#16191b;box-shadow:0 20px 40px -14px rgba(63,214,200,.55)}.cta.w svg{color:#1fb5a8}
.cta.g{color:#fff}.cta.g svg{color:#5fe0d3}
.note{width:330px;padding:22px 24px;border-radius:28px;display:flex;gap:16px;align-items:center;flex:none}
.note img{width:62px;filter:drop-shadow(0 0 18px rgba(63,214,200,.6))}
.note small{display:block;font-size:10px;font-weight:600;letter-spacing:.26em;text-transform:uppercase;color:#5fe0d3}
.note p{margin:6px 0 0;font-size:14.5px;line-height:1.45;color:rgba(255,255,255,.86)}
main.body{max-width:1248px;margin:0 auto;padding:110px 24px 0;display:grid;grid-template-columns:420px minmax(0,1fr);gap:56px;align-items:start}
.col{display:flex;flex-direction:column;gap:24px}
.card{border-radius:34px;padding:34px}
.macro{display:flex;align-items:center;gap:26px;margin-top:26px}
.ringw{position:relative;width:156px;height:156px;flex:none}.ringw svg{width:156px;height:156px}
.ringw .c{position:absolute;inset:0;display:grid;place-content:center;text-align:center}
.ringw b{font-size:40px;font-weight:600;letter-spacing:-.04em}.ringw span{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--mute)}
.mrow{display:flex;flex-direction:column;gap:14px;flex:1;font-size:14px}
.mrow div{display:flex;justify-content:space-between;align-items:center}.mrow span{display:flex;align-items:center;gap:8px;color:var(--mute)}.mrow i{width:8px;height:8px;border-radius:50%}
.ihead{display:flex;justify-content:space-between;align-items:center;gap:10px}
.step{display:flex;align-items:center;gap:4px;padding:4px;border-radius:999px;background:var(--ring)}
.step button{width:32px;height:32px;border-radius:50%;border:0;background:var(--tile);font-size:16px}.step span{padding:0 8px;font-size:13px;font-weight:600;white-space:nowrap}
ul.ing{list-style:none;margin:22px 0 0;padding:0;font-size:15.5px}
ul.ing li{display:flex;align-items:center;gap:14px;padding:14px 0;border-top:1px solid var(--line);cursor:pointer;user-select:none}
.tick{width:26px;height:26px;border-radius:50%;border:1.5px solid var(--tile-bd);flex:none;display:grid;place-items:center;color:transparent;transition:background .25s,border-color .25s}
li.on .tick{background:var(--tq);border-color:var(--tq);color:#fff}li.on .nm,li.on .q{color:var(--faint);text-decoration:line-through}
.nm{flex:1}.q{color:var(--mute);white-space:nowrap;font-variant-numeric:tabular-nums}
.hint{margin-top:18px;display:flex;align-items:center;gap:10px;padding:14px 16px;border-radius:18px;background:var(--tile);border:1px solid var(--tile-bd);font-size:13.5px;color:var(--mute)}
h2{margin:20px 0 0;font-size:clamp(40px,4.4vw,64px);line-height:1;letter-spacing:-.045em;font-weight:600}
ol.steps{list-style:none;margin:48px 0 0;padding:0}
ol.steps li{display:grid;grid-template-columns:110px minmax(0,1fr) auto;gap:24px;align-items:start;padding:32px 0;border-top:1px solid var(--line)}
ol.steps li:last-child{border-bottom:1px solid var(--line)}
.n{font-size:60px;line-height:.9;font-weight:600;letter-spacing:-.045em}
.st{font-size:17px;line-height:1.65;color:var(--ink)}
.tm{padding:8px 14px;border-radius:999px;background:var(--soft);color:var(--kick);font-size:13px;font-weight:600;white-space:nowrap}
.cook{margin-top:36px;display:inline-flex;align-items:center;gap:12px;height:58px;padding:0 28px;border-radius:999px;background:var(--btn);color:var(--btn-ink);font-size:15.5px;font-weight:500;box-shadow:0 14px 30px -14px rgba(0,0,0,.45)}.cook svg{color:var(--tq2)}
.band{position:relative;overflow:hidden;max-width:1200px;margin:120px auto 0;border-radius:44px;padding:76px 80px;background:radial-gradient(520px 520px at 84% 8%,rgba(168,148,62,.42),transparent 62%),radial-gradient(600px 600px at 6% 100%,rgba(22,92,88,.55),transparent 64%),linear-gradient(180deg,#000,#050706);color:#f3f4f2;display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:40px;align-items:center;box-shadow:0 50px 90px -40px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.06)}
.band h3{margin:22px 0 0;font-size:clamp(36px,4vw,60px);line-height:1;letter-spacing:-.045em;font-weight:600}
.band p{margin:20px 0 0;font-size:18px;line-height:1.55;color:#9ba5a4;max-width:520px}
.band img{width:250px;justify-self:center;filter:drop-shadow(0 30px 40px rgba(0,0,0,.5)) drop-shadow(0 0 70px rgba(63,214,200,.45))}
.store{display:inline-flex;align-items:center;gap:10px;height:56px;padding:0 24px;border-radius:999px;color:#fff;font-size:15px;font-weight:500}.store svg{color:#8cf2e6}
footer{max-width:1248px;margin:0 auto;display:flex;justify-content:space-between;gap:16px;padding:40px 24px 56px;font-size:13px;color:var(--faint)}footer b{color:var(--tq);font-weight:600}
.bar{display:none}
.back{position:fixed;inset:0;z-index:60;background:rgba(4,9,9,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);opacity:0;pointer-events:none;transition:opacity .3s}
.back.open{opacity:1;pointer-events:auto}
.sheet{position:fixed;left:50%;bottom:0;z-index:61;width:min(480px,100%);transform:translate(-50%,105%);visibility:hidden;transition:transform .45s cubic-bezier(.22,1,.36,1),visibility 0s linear .45s;border-radius:34px 34px 0 0;background:var(--sheet);box-shadow:0 -30px 60px -20px rgba(0,0,0,.5);padding:10px 18px calc(22px + env(safe-area-inset-bottom));color:var(--ink)}
.sheet.open{transform:translate(-50%,0);visibility:visible;transition:transform .45s cubic-bezier(.22,1,.36,1),visibility 0s}
@media (min-width:861px){.sheet{bottom:auto;top:50%;border-radius:34px;transform:translate(-50%,-44%) scale(.96);opacity:0;pointer-events:none;transition:transform .45s cubic-bezier(.22,1,.36,1),opacity .3s,visibility 0s linear .45s}.sheet.open{transform:translate(-50%,-50%) scale(1);opacity:1;pointer-events:auto;visibility:visible;transition:transform .45s cubic-bezier(.22,1,.36,1),opacity .3s,visibility 0s}}
.grab{width:40px;height:5px;border-radius:3px;background:var(--line);margin:0 auto}
.shead{display:flex;justify-content:space-between;align-items:center;margin-top:14px}
.close{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--ring);border:0}
.prev{margin-top:14px;display:flex;gap:14px;align-items:center;padding:10px;border-radius:24px;background:var(--glass);border:1px solid var(--glass-bd)}
.prev img{width:84px;height:84px;border-radius:18px;object-fit:cover}.prev b{display:block;font-size:16.5px;font-weight:600;letter-spacing:-.02em;line-height:1.25}
.prev span{display:block;margin-top:6px;font-size:12.5px;color:var(--mute)}.prev em{display:block;margin-top:6px;font-style:normal;font-size:12px;color:var(--kick);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:300px}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 6px;margin-top:20px}
.t{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:11.5px;font-weight:500;color:var(--mute);background:none;border:0;padding:0}
.t i{width:58px;height:58px;border-radius:20px;display:grid;place-items:center;font-style:normal;background:var(--tile);border:1px solid var(--tile-bd);color:var(--kick);box-shadow:0 10px 22px -14px rgba(16,60,56,.45);transition:transform .2s}
.t:active i{transform:scale(.94)}
.row{display:flex;align-items:center;gap:14px;width:100%;padding:15px 4px;border:0;border-top:1px solid var(--line);background:none;font-size:15.5px;font-weight:500;text-align:left}
.row i{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--soft);color:var(--kick);font-style:normal;flex:none}
.row span{flex:1}.row small{font-size:12.5px;color:var(--kick);font-weight:600}
.fine{margin:12px 0 0;font-size:12px;line-height:1.45;color:var(--mute);text-align:center}
.missing{min-height:70svh;display:grid;place-content:center;text-align:center;padding:24px}.missing .kick{justify-content:center}
.missing h1{color:var(--ink);font-size:clamp(34px,5vw,56px)}
@media (max-width:860px){
  .navl,.note{display:none}.nav{padding:12px 12px 0}.logo{width:88px;height:36px}.get{height:38px;padding:0 16px;font-size:13px}
  .hero{min-height:100svh;height:auto}.hero>img.ph{object-position:62% 50%}.hero .shade{background:linear-gradient(0deg,rgba(4,9,9,.94) 0%,rgba(4,9,9,.6) 42%,rgba(4,9,9,.08) 72%,rgba(4,9,9,.35) 100%)}
  .hin{padding:120px 22px 118px}h1{font-size:44px;line-height:1}.lead{font-size:15.5px;margin-top:16px}
  .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:26px;font-size:9.5px;letter-spacing:.2em}.stats>div{padding:0 0 0 12px}.stats b{font-size:27px}
  .hero .ctas{display:none}
  main.body{display:flex;flex-direction:column;padding:20px 14px 0;gap:14px}.col{gap:14px;width:100%}.card{border-radius:28px;padding:22px}
  .ringw,.ringw svg{width:104px;height:104px}.ringw b{font-size:28px}.macro{margin-top:16px;gap:18px}
  .mth{padding:12px 8px 0}h2{font-size:40px}ol.steps{margin-top:26px}ol.steps li{grid-template-columns:62px minmax(0,1fr);gap:12px;padding:22px 0}.n{font-size:44px}.tm{grid-column:2;justify-self:start}.st{font-size:15px}
  .cook{display:none}
  .band{margin:22px 14px 0;border-radius:32px;padding:34px 24px 0;grid-template-columns:1fr}.band img{width:150px;margin-top:8px}.band .ctas{display:none}
  footer{flex-direction:column;text-align:center;padding:18px 14px 120px}
  .bar{display:flex;position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:40;gap:8px;padding:8px;border-radius:999px}
  .bar .cta{flex:1;height:52px;padding:0 16px;background:var(--btn);color:var(--btn-ink)}.bar .cta svg{color:var(--tq2)}
  .bar button.sq{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:var(--tile);border:1px solid var(--tile-bd);color:var(--kick)}
}
@media (prefers-reduced-motion:reduce){.fl,.fl2,.kb,.rise,.draw,.sh::after,.hero .aura{animation:none!important}.sheet,.back{transition:none}}
`;

function page(L: L, r: Record<string, any> | null, origin: string, store: string, id: string, lang: string, nonce: string): string {
  const htmlLang = esc(lang === 'ua' ? 'uk' : lang);
  const head = (title: string, desc: string, ogImg: string, url: string) => `<!DOCTYPE html><html lang="${htmlLang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title} · Holo Fridge</title><meta name="description" content="${desc}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Holo Fridge"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">${ogImg ? `<meta property="og:image" content="${ogImg}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${ogImg}">` : ''}
<meta name="theme-color" content="#F8FCFF" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap&subset=cyrillic,latin-ext">
<style>${CSS}</style></head><body>`;

  if (!r) {
    return `${head('Holo Fridge', esc(L.missing), '', `${origin}/r/${esc(id)}`)}
<main class="missing"><div class="kick">Holo Fridge</div><h1>${esc(L.missing)}</h1><div class="ctas" style="justify-content:center"><a class="cook" href="${esc(store)}">${ICON.arrow}${esc(L.get)}</a></div></main></body></html>`;
  }

  const title = esc(r.title);
  const words = String(r.title ?? '').trim().split(/\s+/);
  const titleHtml = words.length > 1 ? `${esc(words.slice(0, -1).join(' '))} <span class="grad">${esc(words[words.length - 1])}</span>` : title;
  const desc = esc(r.shortDescription || r.description || L.foot);
  const img = imageOf(r, origin);
  const url = `${origin}/r/${esc(id)}?lang=${esc(lang)}`;
  const ogImg = `${origin}/r/${esc(id)}/og.png?lang=${esc(lang)}`;
  const mins = minutesOf(r);
  const servings = Number(r.meta?.servings || r.servings) || null;
  const kcal = per(r.calories), protein = per(r.protein), carbs = per(r.carbs), fat = per(r.fats ?? r.fat);
  const ings: { quantity?: string; unit?: string; item?: string; name?: string }[] = r.ingredients ?? [];
  const steps: { text?: string; description?: string }[] = r.steps ?? [];
  const stepMin = (t: string) => { const m = t.match(/(\d{1,3})\s*(?:-|–)?\s*(?:\d{1,3}\s*)?(?:min|minutes|minute|хв|мин|minut|Min)/i); return m ? `${m[1]} ${L.min}` : ''; };
  const deep = `holo-fridge://recipe/${esc(id)}`;

  // The calorie ring splits by each macro's share of energy; missing macros leave the ring to kcal alone.
  const C = 440;
  const kP = (protein ?? 0) * 4, kC = (carbs ?? 0) * 4, kF = (fat ?? 0) * 9, tot = kP + kC + kF;
  const seg = (v: number, off: number, color: string) => tot ? `<circle class="draw" cx="78" cy="78" r="70" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${Math.max(0, (v / tot) * C - 8).toFixed(1)} ${C}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 78 78)"/>` : '';
  const ring = `<svg viewBox="0 0 156 156" aria-hidden="true"><circle cx="78" cy="78" r="70" fill="none" stroke="var(--ring)" stroke-width="9"/>${seg(kP, 0, 'var(--tq)')}${seg(kC, (kP / (tot || 1)) * C, '#7fe3d9')}${seg(kF, ((kP + kC) / (tot || 1)) * C, '#e9d9a6')}</svg>`;

  const statsHtml = [
    mins ? `<div><b>${mins}</b>${esc(L.min)}</div>` : '',
    servings ? `<div><b>${servings}</b>${esc(L.servings)}</div>` : '',
    kcal ? `<div><b>${kcal}</b>${esc(L.kcal)}</div>` : '',
    protein ? `<div><b>${protein} g</b>${esc(L.protein.replace(/^g\s+/, ''))}</div>` : '',
  ].join('');
  const shareText = esc(`${r.title} — Holo Fridge`);
  const enc = (s: string) => encodeURIComponent(s);
  const plainUrl = `${origin}/r/${id}?lang=${lang}`;
  const shareMsg = `${r.title} — Holo Fridge ${plainUrl}`;

  return `${head(title, desc, ogImg, url)}
<header class="hero">
${img ? `<img class="ph kb" src="${esc(img)}" alt="${title}">` : ''}<div class="shade"></div><div class="aura"></div>
<nav class="nav"><div class="pill dglass"><a href="${SITE}" aria-label="Holo Fridge"><img class="logo" src="${SITE}/holo-logo.png" alt="Holo Fridge" style="object-fit:cover"></a>
<div class="navl"><a href="${SITE}">${esc(L.navRecipes)}</a><a href="${SITE}">${esc(L.navHow)}</a><a href="${SITE}">${esc(L.navTrainers)}</a></div>
<a class="get" href="${esc(store)}">${esc(L.get)}</a></div></nav>
<div class="hin"><div class="htext rise">
<div class="kick" style="color:#5fe0d3">${esc(L.eyebrow)}</div><h1>${titleHtml}</h1>${desc ? `<p class="lead">${desc}</p>` : ''}
${statsHtml ? `<div class="stats">${statsHtml}</div>` : ''}
<div class="ctas"><a class="cta w" href="${deep}">${ICON.arrow}${esc(L.open)}</a><button type="button" class="cta g dglass" data-share>${ICON.share}${esc(L.share)}</button></div>
</div>
<div class="note dglass fl2 sh"><img class="fl" src="${SITE}/v4/holo-day.webp" alt=""><div><small>${esc(L.note)}</small><p>${esc(L.noteText)}</p></div></div>
</div></header>

<main class="body">
<div class="col">
${kcal ? `<section class="card glass sh"><div class="kick">${esc(L.per)}</div><div class="macro"><div class="ringw">${ring}<div class="c"><b>${kcal}</b><span>${esc(L.kcal)}</span></div></div>
<div class="mrow">${protein ? `<div><span><i style="background:var(--tq)"></i>${esc(L.proteinWord)}</span><b>${protein} g</b></div>` : ''}${carbs ? `<div><span><i style="background:#7fe3d9"></i>${esc(L.carbs)}</span><b>${carbs} g</b></div>` : ''}${fat ? `<div><span><i style="background:#d6bd6e"></i>${esc(L.fat)}</span><b>${fat} g</b></div>` : ''}</div></div></section>` : ''}
${ings.length ? `<section class="card glass sh"><div class="ihead"><div class="kick">${esc(L.ingredients)}</div>${servings ? `<div class="step"><button type="button" data-serv="-1" aria-label="${esc(L.fewer)}">−</button><span><b data-servn>${servings}</b> ${esc(L.servings)}</span><button type="button" data-serv="1" aria-label="${esc(L.moreServ)}">+</button></div>` : ''}</div>
<ul class="ing">${ings.map((i) => `<li role="checkbox" aria-checked="false" tabindex="0"><span class="tick">${ICON.tick}</span><span class="nm">${esc(i.item ?? i.name)}</span><span class="q" data-q="${esc(i.quantity ?? '')}" data-u="${esc(i.unit ?? '')}">${esc([i.quantity, i.unit].filter(Boolean).join(' '))}</span></li>`).join('')}</ul>
<div class="hint">${ICON.link.replace('width="18" height="18"', 'width="16" height="16"')}${esc(L.tick)}</div></section>` : ''}
</div>
<div class="mth">
<div class="kick">${esc(L.steps)} · ${esc(fill(L.stepsN, steps.length))}</div>
<h2 class="rise">${mins ? esc(fill(L.calm, mins)) : esc(L.calmNoTime)}</h2>
<ol class="steps">${steps.map((s, n) => { const t = String(s.text ?? s.description ?? ''); const tm = stepMin(t); return `<li><span class="n gradd">${String(n + 1).padStart(2, '0')}</span><div class="st">${esc(t)}</div>${tm ? `<span class="tm">${esc(tm)}</span>` : '<span></span>'}</li>`; }).join('')}</ol>
<a class="cook" href="${deep}">${ICON.play}${esc(L.cook)}</a>
</div>
</main>

<section class="band"><div><div class="kick" style="color:#3fd6c8">Holo Fridge</div><h3>${esc(L.band)}</h3><p>${esc(L.bandSub)}</p>
<div class="ctas"><a class="store dglass" href="${esc(store)}">${ICON.apple}App Store</a><a class="store dglass" href="${esc(store)}">${ICON.gp}Google Play</a></div></div>
<img class="fl" src="${SITE}/v4/holo-day.webp" alt="Holo"></section>
<footer><span>© ${new Date().getFullYear()} <b>Holo Fridge</b></span><span>${esc(L.foot)}</span></footer>

<div class="bar glass"><a class="cta" href="${deep}">${ICON.arrow}${esc(L.open)}</a><button type="button" class="sq" data-share aria-label="${esc(L.share)}">${ICON.share}</button></div>

<div class="back" data-close></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(L.share)}" aria-hidden="true">
<div class="grab"></div>
<div class="shead"><div class="kick">${esc(L.share)}</div><button type="button" class="close" data-close aria-label="${esc(L.close)}">${ICON.x}</button></div>
<div class="prev">${img ? `<img src="${esc(img)}" alt="">` : ''}<div style="min-width:0"><b>${title}</b><span>${[mins ? `${mins} ${esc(L.min)}` : '', kcal ? `${kcal} ${esc(L.kcal)}` : '', protein ? `${protein} ${esc(L.protein)}` : ''].filter(Boolean).join(' · ')}</span><em>${esc(plainUrl.replace(/^https?:\/\//, ''))}</em></div></div>
<div class="grid">
<button type="button" class="t" data-img="story">${'<i>' + ICON.ig + '</i>'}${esc(L.story)}</button>
<button type="button" class="t" data-img="post">${'<i>' + ICON.img + '</i>'}${esc(L.post)}</button>
<a class="t" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(shareMsg)}"><i>${ICON.wa}</i>WhatsApp</a>
<a class="t" target="_blank" rel="noopener" href="https://t.me/share/url?url=${enc(plainUrl)}&amp;text=${enc(String(r.title))}"><i>${ICON.tg}</i>Telegram</a>
<a class="t" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${enc(plainUrl)}"><i>${ICON.fb}</i>Facebook</a>
<button type="button" class="t" data-img="story"><i>${ICON.tt}</i>TikTok</button>
<a class="t" href="sms:?&amp;body=${enc(shareMsg)}"><i>${ICON.sms}</i>${esc(L.messages)}</a>
<button type="button" class="t" data-native><i>${ICON.more}</i>${esc(L.more)}</button>
</div>
<div style="margin-top:16px">
<button type="button" class="row" data-copy><i>${ICON.link}</i><span>${esc(L.copy)}</span><small data-copied hidden>${esc(L.copied)}</small></button>
<a class="row" href="${origin}/r/${esc(id)}/story.png?lang=${esc(lang)}&amp;download=1" data-save><i>${ICON.dl}</i><span>${esc(L.saveImage)}</span><small style="color:var(--mute);font-weight:400">${esc(L.story)} · ${esc(L.post)}</small></a>
</div>
<p class="fine">${esc(L.anyone)}</p>
</div>

<script nonce="${nonce}">
(function(){
  var url=${JSON.stringify(plainUrl)}, title=${JSON.stringify(String(r.title))}, text=${JSON.stringify(`${r.title} — Holo Fridge`)}, base=${JSON.stringify(`${origin}/r/${id}`)}, lang=${JSON.stringify(lang)};
  var dark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  var sheet=document.querySelector('.sheet'), back=document.querySelector('.back');
  function open(){sheet.classList.add('open');back.classList.add('open');sheet.setAttribute('aria-hidden','false');}
  function close(){sheet.classList.remove('open');back.classList.remove('open');sheet.setAttribute('aria-hidden','true');}
  document.querySelectorAll('[data-share]').forEach(function(b){b.addEventListener('click',open);});
  document.querySelectorAll('[data-close]').forEach(function(b){b.addEventListener('click',close);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
  var copy=document.querySelector('[data-copy]');
  if(copy)copy.addEventListener('click',function(){
    var done=function(){var s=copy.querySelector('[data-copied]');if(s){s.hidden=false;setTimeout(function(){s.hidden=true;},2200);}};
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(url).then(done,function(){window.prompt('',url);});}else{window.prompt('',url);}
  });
  var nat=document.querySelector('[data-native]');
  if(nat)nat.addEventListener('click',function(){if(navigator.share){navigator.share({title:title,text:text,url:url}).catch(function(){});}else if(copy){copy.click();}});
  function img(kind){return base+'/'+kind+'.png?lang='+encodeURIComponent(lang)+'&theme='+(dark?'dark':'light');}
  document.querySelectorAll('[data-img]').forEach(function(b){b.addEventListener('click',function(){
    var kind=b.getAttribute('data-img'), src=img(kind);
    fetch(src).then(function(r){return r.blob();}).then(function(blob){
      var file=new File([blob],'holo-fridge-'+kind+'.png',{type:'image/png'});
      if(navigator.canShare&&navigator.canShare({files:[file]})){return navigator.share({files:[file],title:title,text:url});}
      var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;document.body.appendChild(a);a.click();a.remove();
    }).catch(function(){window.open(src,'_blank');});
  });});
  var save=document.querySelector('[data-save]'); if(save) save.setAttribute('href', img('story')+'&download=1');
  document.querySelectorAll('ul.ing li').forEach(function(li){
    var t=function(){var on=!li.classList.contains('on');li.classList.toggle('on',on);li.setAttribute('aria-checked',on?'true':'false');};
    li.addEventListener('click',t);li.addEventListener('keydown',function(e){if(e.key===' '||e.key==='Enter'){e.preventDefault();t();}});
  });
  var sn=document.querySelector('[data-servn]');
  if(sn){var base0=+sn.textContent, cur=base0;
    var parse=function(s){s=String(s).trim().replace(',','.');var m=s.match(/^(\\d+)\\s+(\\d+)\\/(\\d+)/);if(m)return +m[1]+ +m[2]/ +m[3];m=s.match(/^(\\d+)\\/(\\d+)/);if(m)return +m[1]/ +m[2];m=s.match(/^\\d+(\\.\\d+)?/);return m?+m[0]:null;};
    var fmt=function(x){if(x>=10)return String(Math.round(x));var r=Math.round(x*4)/4;var w=Math.floor(r),f=r-w;var fr=f===.25?'¼':f===.5?'½':f===.75?'¾':'';return (w?String(w):'')+fr||'0';};
    document.querySelectorAll('[data-serv]').forEach(function(b){b.addEventListener('click',function(){
      cur=Math.max(1,Math.min(24,cur+ +b.getAttribute('data-serv')));sn.textContent=cur;
      document.querySelectorAll('.q').forEach(function(q){var v=parse(q.getAttribute('data-q'));var u=q.getAttribute('data-u')||'';
        if(v===null){return;}var rest=String(q.getAttribute('data-q')).replace(/^[\\d.,\\/\\s]+/,'');q.textContent=[fmt(v*cur/base0)+(rest?' '+rest:''),u].filter(Boolean).join(' ');});
    });});
  }
})();
</script>
</body></html>`;
}

export default router;
