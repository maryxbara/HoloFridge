/**
 * Notification Service
 * Manages in-app notifications, push token registration, and push dispatch via Expo Push API.
 */

import { supabase } from '../config/supabase.js';
import { enqueuePushBatches, type PushBatchJob } from '../jobs/pushBatchWorker.js';
import { translateProductNames } from '../utils/productNameTranslation.js';

export type NotificationType =
  | 'expiry_warning'
  | 'expiry_today'
  | 'achievement_unlocked'
  | 'recipe_suggestion'
  | 'shopping_reminder'
  | 'streak_milestone'
  | 'holo_tip'
  | 'social_activity'
  | 'weekly_summary'
  | 'family_inventory_deleted'
  | 'family_shopping_deleted'
  // A plan offered over the Best Trainer bridge. Its own type rather than
  // `holo_tip` because the app routes a tap on `data.type`, and it must be in
  // `notifications_type_check` or the insert is rejected — see migration
  // 20260916120100_notifications_allow_trainer_plan_type.sql.
  | 'trainer_plan'
  | 'trainer_message'
  // The Sunday check-in reminder (coach/checkinReminder.ts); migration
  // 20261218120000_notifications_allow_trainer_checkin_type.sql.
  | 'trainer_checkin';

export interface Notification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read: boolean;
  created_at: string;
}

/* ---------- push tokens ---------- */

export async function registerPushToken(
  userId: string,
  token: string,
  platform: 'ios' | 'android' | 'web',
): Promise<void> {
  // A device token belongs to whoever is signed in on that phone now. Without this, a phone that
  // once signed into another account kept receiving that account's pushes (2 Dec 2026: trainer
  // messages for one Holo account arrived on a phone signed into another).
  await supabase.from('push_tokens').delete().eq('token', token).neq('user_id', userId);
  await supabase
    .from('push_tokens')
    .upsert({ user_id: userId, token, platform }, { onConflict: 'user_id,token' });
}

export async function unregisterPushToken(userId: string, token: string): Promise<void> {
  await supabase.from('push_tokens').delete().eq('user_id', userId).eq('token', token);
}

/* ---------- in-app notifications ---------- */

export async function getNotifications(
  userId: string,
  limit = 50,
  offset = 0,
): Promise<{ notifications: Notification[]; unreadCount: number }> {
  const [{ data, error }, { count }] = await Promise.all([
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1),
    supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('read', false),
  ]);

  if (error) throw error;
  return { notifications: (data ?? []) as Notification[], unreadCount: count ?? 0 };
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  await supabase
    .from('notifications')
    .update({ read: true })
    .eq('id', notificationId)
    .eq('user_id', userId);
}

export async function markAllRead(userId: string): Promise<void> {
  await supabase
    .from('notifications')
    .update({ read: true })
    .eq('user_id', userId)
    .eq('read', false);
}

export async function clearAllNotifications(userId: string): Promise<void> {
  await supabase.from('notifications').delete().eq('user_id', userId);
}

/* ---------- send notification ---------- */

export async function sendNotification(
  userId: string,
  type: NotificationType,
  title: string,
  body: string,
  data: Record<string, unknown> = {},
): Promise<void> {
  // 1. Insert in-app notification
  await supabase.from('notifications').insert({
    user_id: userId,
    type,
    title,
    body,
    data,
  });

  // 2. Check if user has notifications enabled
  const { data: settingsRow } = await supabase
    .from('user_settings')
    .select('notifications_enabled')
    .eq('user_id', userId)
    .single();

  if (!settingsRow?.notifications_enabled) return;

  // 3. Send push notifications via Expo Push API
  const { data: tokens } = await supabase
    .from('push_tokens')
    .select('token')
    .eq('user_id', userId);

  if (!tokens || tokens.length === 0) return;

  const messages: PushBatchJob['messages'] = tokens.map((t) => ({
    to: t.token,
    title,
    body,
    data,
    sound: 'default' as const,
    badge: 1,
  }));

  try {
    await enqueuePushBatches(messages);
  } catch (err) {
    console.error('[NotificationService] Push enqueue failed:', err);
  }
}

/* ---------- i18n helpers ---------- */

const EXPIRY_TRANSLATIONS: Record<string, {
  todayTitle: string;
  warningTitle: (days: number) => string;
  todayBody: (names: string) => string;
  warningBody: (names: string) => string;
}> = {
  en: {
    todayTitle: 'Items expiring today!',
    warningTitle: (days) => `Items expiring in ${days} days`,
    todayBody: (names) => `${names} expire today. Time to cook!`,
    warningBody: (names) => `${names} will expire soon. Time to cook!`,
  },
  ua: {
    todayTitle: 'Продукти закінчуються сьогодні!',
    warningTitle: (days) => `Продукти закінчуються через ${days} днів`,
    todayBody: (names) => `${names} — закінчуються сьогодні. Час готувати!`,
    warningBody: (names) => `${names} — скоро закінчуються. Час готувати!`,
  },
  ru: {
    todayTitle: 'Продукты истекают сегодня!',
    warningTitle: (days) => `Продукты истекают через ${days} дней`,
    todayBody: (names) => `${names} — истекают сегодня. Пора готовить!`,
    warningBody: (names) => `${names} — скоро истекут. Пора готовить!`,
  },
  pl: {
    todayTitle: 'Produkty wygasają dzisiaj!',
    warningTitle: (days) => `Produkty wygasają za ${days} dni`,
    todayBody: (names) => `${names} — wygasają dzisiaj. Czas gotować!`,
    warningBody: (names) => `${names} — wkrótce wygasną. Czas gotować!`,
  },
  de: {
    todayTitle: 'Produkte laufen heute ab!',
    warningTitle: (days) => `Produkte laufen in ${days} Tagen ab`,
    todayBody: (names) => `${names} laufen heute ab. Zeit zum Kochen!`,
    warningBody: (names) => `${names} laufen bald ab. Zeit zum Kochen!`,
  },
  fr: {
    todayTitle: "Produits expirant aujourd'hui !",
    warningTitle: (days) => `Produits expirant dans ${days} jours`,
    todayBody: (names) => `${names} expirent aujourd'hui. C'est l'heure de cuisiner !`,
    warningBody: (names) => `${names} expirent bientôt. C'est l'heure de cuisiner !`,
  },
  es: {
    todayTitle: '¡Productos que vencen hoy!',
    warningTitle: (days) => `Productos que vencen en ${days} días`,
    todayBody: (names) => `${names} vencen hoy. ¡Hora de cocinar!`,
    warningBody: (names) => `${names} vencen pronto. ¡Hora de cocinar!`,
  },
  it: {
    todayTitle: 'Prodotti in scadenza oggi!',
    warningTitle: (days) => `Prodotti in scadenza tra ${days} giorni`,
    todayBody: (names) => `${names} scadono oggi. È ora di cucinare!`,
    warningBody: (names) => `${names} scadono presto. È ora di cucinare!`,
  },
  lt: {
    todayTitle: 'Produktai baigiasi šiandien!',
    warningTitle: (days) => `Produktai baigiasi po ${days} dienų`,
    todayBody: (names) => `${names} baigiasi šiandien. Laikas gaminti!`,
    warningBody: (names) => `${names} netrukus baigsis. Laikas gaminti!`,
  },
  ro: {
    todayTitle: 'Produse care expiră astăzi!',
    warningTitle: (days) => `Produse care expiră în ${days} zile`,
    todayBody: (names) => `${names} expiră astăzi. E timpul să gătești!`,
    warningBody: (names) => `${names} expiră curând. E timpul să gătești!`,
  },
  nl: {
    todayTitle: 'Producten die vandaag verlopen',
    warningTitle: (days) => `Producten die over ${days} dagen verlopen`,
    todayBody: (names) => `${names} verlopen vandaag — tijd om te koken.`,
    warningBody: (names) => `${names} verlopen binnenkort — tijd om te koken.`,
  },
  sv: {
    todayTitle: 'Varor som går ut i dag',
    warningTitle: (days) => `Varor som går ut om ${days} dagar`,
    todayBody: (names) => `${names} går ut i dag — dags att laga mat.`,
    warningBody: (names) => `${names} går snart ut — dags att laga mat.`,
  },
  da: {
    todayTitle: 'Varer der udløber i dag',
    warningTitle: (days) => `Varer der udløber om ${days} dage`,
    todayBody: (names) => `${names} udløber i dag — tid til at lave mad.`,
    warningBody: (names) => `${names} udløber snart — tid til at lave mad.`,
  },
  fi: {
    todayTitle: 'Tuotteita vanhenee tänään',
    warningTitle: (days) => `Tuotteita vanhenee ${days} päivän kuluttua`,
    todayBody: (names) => `${names} vanhenevat tänään — aika kokata.`,
    warningBody: (names) => `${names} vanhenevat pian — aika kokata.`,
  },
  pt: {
    todayTitle: 'Produtos que vencem hoje',
    warningTitle: (days) => `Produtos que vencem em ${days} dias`,
    todayBody: (names) => `${names} vencem hoje — hora de cozinhar.`,
    warningBody: (names) => `${names} vencem em breve — hora de cozinhar.`,
  },
};

function getExpiryNotificationText(
  lang: string,
  isToday: boolean,
  daysAhead: number,
  names: string,
): { title: string; body: string } {
  const t = EXPIRY_TRANSLATIONS[lang] || EXPIRY_TRANSLATIONS['en'];
  return {
    title: isToday ? t.todayTitle : t.warningTitle(daysAhead),
    body: isToday ? t.todayBody(names) : t.warningBody(names),
  };
}

const RECIPE_SUGGESTION_TRANSLATIONS: Record<string, { title: string; body: (count: number) => string }> = {
  en: { title: '🍽 Time to cook!', body: (count) => `You have ${count} products expiring soon. Check out recipe ideas!` },
  ua: { title: '🍽 Час готувати!', body: (count) => `У вас ${count} продуктів скоро закінчуються. Перегляньте ідеї рецептів!` },
  ru: { title: '🍽 Время готовить!', body: (count) => `У вас ${count} продуктов скоро истекают. Посмотрите идеи рецептов!` },
  pl: { title: '🍽 Czas gotować!', body: (count) => `Masz ${count} produktów, które wkrótce wygasną. Sprawdź pomysły na przepisy!` },
  de: { title: '🍽 Zeit zum Kochen!', body: (count) => `Du hast ${count} Produkte, die bald ablaufen. Schau dir Rezeptideen an!` },
  fr: { title: '🍽 C\'est l\'heure de cuisiner !', body: (count) => `Vous avez ${count} produits qui expirent bientôt. Découvrez des idées de recettes !` },
  es: { title: '🍽 ¡Hora de cocinar!', body: (count) => `Tienes ${count} productos que vencen pronto. ¡Mira ideas de recetas!` },
  it: { title: '🍽 È ora di cucinare!', body: (count) => `Hai ${count} prodotti in scadenza. Scopri idee per ricette!` },
  lt: { title: '🍽 Laikas gaminti!', body: (count) => `Turite ${count} produktų, kurie netrukus baigsis. Peržiūrėkite receptų idėjas!` },
  ro: { title: '🍽 E timpul să gătești!', body: (count) => `Ai ${count} produse care expiră curând. Descoperă idei de rețete!` },
  nl: { title: '🍽 Tijd om te koken', body: (count) => `Je hebt ${count} producten die binnenkort verlopen, dus bekijk een paar receptideeën.` },
  sv: { title: '🍽 Dags att laga mat', body: (count) => `Du har ${count} varor som snart går ut, så ta en titt på några receptidéer.` },
  da: { title: '🍽 Tid til at lave mad', body: (count) => `Du har ${count} varer, der snart udløber, så kig på et par opskriftsidéer.` },
  fi: { title: '🍽 Aika kokata', body: (count) => `Sinulla on ${count} pian vanhenevaa tuotetta, joten vilkaise reseptivinkkejä.` },
  pt: { title: '🍽 Hora de cozinhar', body: (count) => `Você tem ${count} produtos que vencem em breve, então dê uma olhada em ideias de receitas.` },
};

const SHOPPING_REMINDER_TRANSLATIONS: Record<string, { title: string; body: string }> = {
  en: { title: '🛒 Shopping list reminder', body: 'Your shopping list is waiting. A quick look before the weekend.' },
  ua: { title: '🛒 Нагадування про покупки', body: 'Ваш список покупок чекає. Загляньте перед вихідними.' },
  ru: { title: '🛒 Напоминание о покупках', body: 'Ваш список покупок ждёт. Загляните перед выходными.' },
  pl: { title: '🛒 Przypomnienie o zakupach', body: 'Twoja lista zakupów czeka. Rzut oka przed weekendem.' },
  de: { title: '🛒 Einkaufserinnerung', body: 'Deine Einkaufsliste wartet. Ein kurzer Blick vor dem Wochenende.' },
  fr: { title: '🛒 Rappel de courses', body: 'Votre liste de courses vous attend. Un coup d\'œil avant le week-end.' },
  es: { title: '🛒 Recordatorio de compras', body: 'Tu lista de la compra te espera. Un vistazo antes del fin de semana.' },
  it: { title: '🛒 Promemoria spesa', body: 'La tua lista della spesa ti aspetta. Un\'occhiata prima del weekend.' },
  lt: { title: '🛒 Pirkinių priminimas', body: 'Jūsų pirkinių sąrašas laukia. Žvilgtelėkite prieš savaitgalį.' },
  ro: { title: '🛒 Memento cumpărături', body: 'Lista ta de cumpărături te așteaptă. O privire înainte de weekend.' },
  nl: { title: '🛒 Herinnering boodschappenlijst', body: 'Je boodschappenlijst wacht op een korte blik voor het weekend.' },
  sv: { title: '🛒 Påminnelse om inköpslistan', body: 'Din inköpslista väntar på en snabb titt före helgen.' },
  da: { title: '🛒 Påmindelse om indkøbslisten', body: 'Din indkøbsliste venter på et hurtigt kig før weekenden.' },
  fi: { title: '🛒 Muistutus ostoslistasta', body: 'Ostoslistasi odottaa pikaista vilkaisua ennen viikonloppua.' },
  pt: { title: '🛒 Lembrete da lista de compras', body: 'Sua lista de compras espera uma olhada rápida antes do fim de semana.' },
};

/**
 * Notification sent to a product's owner when another family member deletes
 * (or fully consumes via a recipe) that product from the shared inventory.
 * Covers every language the app currently supports.
 */
const FAMILY_DELETION_TRANSLATIONS: Record<string, {
  title: string;
  body: (deleter: string, product: string) => string;
}> = {
  en: { title: 'Product removed from shared fridge', body: (d, p) => `${d} deleted "${p}" from your shared inventory.` },
  ua: { title: 'Продукт видалено зі спільного холодильника', body: (d, p) => `${d} видалив(-ла) «${p}» з вашого спільного інвентарю.` },
  ru: { title: 'Продукт удалён из общего холодильника', body: (d, p) => `${d} удалил(а) «${p}» из вашего общего инвентаря.` },
  pl: { title: 'Produkt usunięty ze wspólnej lodówki', body: (d, p) => `${d} usunął(-ęła) „${p}” z Twojego wspólnego spisu.` },
  de: { title: 'Produkt aus dem geteilten Kühlschrank entfernt', body: (d, p) => `${d} hat „${p}“ aus deinem geteilten Bestand gelöscht.` },
  fr: { title: 'Produit supprimé du frigo partagé', body: (d, p) => `${d} a supprimé « ${p} » de votre inventaire partagé.` },
  es: { title: 'Producto eliminado del refrigerador compartido', body: (d, p) => `${d} eliminó "${p}" de tu inventario compartido.` },
  it: { title: 'Prodotto rimosso dal frigo condiviso', body: (d, p) => `${d} ha eliminato "${p}" dal tuo inventario condiviso.` },
  lt: { title: 'Produktas pašalintas iš bendro šaldytuvo', body: (d, p) => `${d} ištrynė „${p}“ iš jūsų bendro inventoriaus.` },
  ro: { title: 'Produs eliminat din frigiderul partajat', body: (d, p) => `${d} a șters „${p}” din inventarul tău partajat.` },
  nl: { title: 'Product verwijderd uit de gedeelde koelkast', body: (d, p) => `${d} heeft "${p}" uit je gedeelde voorraad verwijderd.` },
  sv: { title: 'Produkt borttagen från delat kylskåp', body: (d, p) => `${d} tog bort "${p}" från ditt delade lager.` },
  da: { title: 'Produkt fjernet fra delt køleskab', body: (d, p) => `${d} slettede "${p}" fra dit delte lager.` },
  fi: { title: 'Tuote poistettu jaetusta jääkaapista', body: (d, p) => `${d} poisti tuotteen "${p}" jaetusta varastostasi.` },
  pt: { title: 'Produto removido da geladeira compartilhada', body: (d, p) => `${d} excluiu "${p}" do seu inventário compartilhado.` },
};

/**
 * Same notification, for the products a member cooked with rather than threw
 * away: the owner is told their food was used for a meal, not deleted.
 */
const FAMILY_RECIPE_USE_TRANSLATIONS: Record<string, {
  title: string;
  body: (cook: string, product: string) => string;
}> = {
  en: { title: 'Product used for a recipe', body: (c, p) => `${c} used "${p}" from your shared inventory for a recipe.` },
  ua: { title: 'Продукт використано для страви', body: (c, p) => `${c} використав(-ла) «${p}» зі вашого спільного інвентарю для страви.` },
  ru: { title: 'Продукт использован для блюда', body: (c, p) => `${c} использовал(а) «${p}» из вашего общего инвентаря для блюда.` },
  pl: { title: 'Produkt użyty do posiłku', body: (c, p) => `${c} użył(a) „${p}” z Twojego wspólnego spisu do posiłku.` },
  de: { title: 'Produkt für ein Gericht verwendet', body: (c, p) => `${c} hat „${p}“ aus deinem geteilten Bestand für ein Gericht verwendet.` },
  fr: { title: 'Produit utilisé pour un plat', body: (c, p) => `${c} a utilisé « ${p} » de votre inventaire partagé pour un plat.` },
  es: { title: 'Producto usado en una receta', body: (c, p) => `${c} usó "${p}" de tu inventario compartido para una receta.` },
  it: { title: 'Prodotto usato per una ricetta', body: (c, p) => `${c} ha usato "${p}" del tuo inventario condiviso per una ricetta.` },
  lt: { title: 'Produktas panaudotas patiekalui', body: (c, p) => `${c} panaudojo „${p}“ iš jūsų bendro inventoriaus patiekalui.` },
  ro: { title: 'Produs folosit pentru o rețetă', body: (c, p) => `${c} a folosit „${p}” din inventarul tău partajat pentru o rețetă.` },
  nl: { title: 'Product gebruikt voor een recept', body: (c, p) => `${c} heeft "${p}" uit je gedeelde voorraad voor een recept gebruikt.` },
  sv: { title: 'Produkt använd i en maträtt', body: (c, p) => `${c} använde "${p}" från ditt delade lager i en maträtt.` },
  da: { title: 'Produkt brugt til en ret', body: (c, p) => `${c} brugte "${p}" fra dit delte lager til en ret.` },
  fi: { title: 'Tuote käytetty ruoanlaittoon', body: (c, p) => `${c} käytti tuotetta "${p}" jaetusta varastostasi ruoanlaittoon.` },
  pt: { title: 'Produto usado em uma receita', body: (c, p) => `${c} usou "${p}" do seu inventário compartilhado em uma receita.` },
};

/**
 * Whether the recipient still wants to hear about family activity. Opt-out
 * rather than opt-in: a preference that has not been written yet counts as
 * wanted, so an older row does not silently stop telling an owner that someone
 * else took their food.
 */
function wantsFamilyNotifications(prefs: unknown): boolean {
  if (!prefs || typeof prefs !== 'object') return true;
  return (prefs as Record<string, unknown>).family !== false;
}

/**
 * The language a family notification is written in: the recipient's own
 * preference, or English.
 *
 * It used to fall back to the language of the member who acted, on the theory
 * that a household shares a language. It does not reliably, and the cost of
 * being wrong is a notification in a language the reader does not speak,
 * arriving on their phone about their own food. A recipient with no preference
 * gets English, which is also what the rest of the app shows them.
 */
function resolveRecipientLanguage(recipientLanguage: string | null | undefined): string {
  return (recipientLanguage || 'en').toLowerCase();
}

/**
 * Notify the owner of one or more shared inventory products that a family member
 * deleted them. A single notification is sent even when several products were
 * removed at once — it lists every affected product. The owner's own language
 * preference is used for the message text.
 */
export async function sendFamilyDeletionNotification(
  ownerUserId: string,
  deleterName: string,
  productNames: string | string[],
  extraData: Record<string, unknown> = {},
  /** The products went into a meal, so the owner is told that instead. */
  usedForRecipe = false,
): Promise<void> {
  const names = (Array.isArray(productNames) ? productNames : [productNames]).filter(Boolean);
  if (names.length === 0) return;

  const { data: settingsRow } = await supabase
    .from('user_settings')
    .select('language, notification_prefs')
    .eq('user_id', ownerUserId)
    .maybeSingle();

  if (!wantsFamilyNotifications(settingsRow?.notification_prefs)) return;

  const lang = resolveRecipientLanguage(settingsRow?.language);
  const translations = usedForRecipe ? FAMILY_RECIPE_USE_TRANSLATIONS : FAMILY_DELETION_TRANSLATIONS;
  const t = translations[lang] || translations['en'];

  // The deleter stored these names in their own language; the owner reads them
  // in theirs.
  const localizedNames = translateProductNames(names, lang);
  const productList = localizedNames.join(', ');

  await sendNotification(
    ownerUserId,
    'family_inventory_deleted',
    t.title,
    t.body(deleterName, productList),
    {
      productName: productList,
      productNames: localizedNames,
      productCount: names.length,
      deletedBy: deleterName,
      usedForRecipe,
      ...extraData,
    },
  );
}

/**
 * Notification sent to a shopping list item's owner when another family member
 * removes that item from the shared shopping list. Covers every language the app
 * currently supports.
 */
const FAMILY_SHOPPING_DELETION_TRANSLATIONS: Record<string, {
  title: string;
  body: (deleter: string, item: string) => string;
}> = {
  en: { title: 'Item removed from your shopping list', body: (d, i) => `${d} deleted "${i}" from your shopping list.` },
  ua: { title: 'Товар видалено зі списку покупок', body: (d, i) => `${d} видалив(-ла) «${i}» з вашого списку покупок.` },
  ru: { title: 'Товар удалён из списка покупок', body: (d, i) => `${d} удалил(а) «${i}» из вашего списка покупок.` },
  pl: { title: 'Produkt usunięty z listy zakupów', body: (d, i) => `${d} usunął(-ęła) „${i}” z Twojej listy zakupów.` },
  de: { title: 'Artikel von deiner Einkaufsliste entfernt', body: (d, i) => `${d} hat „${i}“ von deiner Einkaufsliste gelöscht.` },
  fr: { title: 'Article supprimé de votre liste de courses', body: (d, i) => `${d} a supprimé « ${i} » de votre liste de courses.` },
  es: { title: 'Artículo eliminado de tu lista de compras', body: (d, i) => `${d} eliminó "${i}" de tu lista de compras.` },
  it: { title: 'Articolo rimosso dalla tua lista della spesa', body: (d, i) => `${d} ha eliminato "${i}" dalla tua lista della spesa.` },
  lt: { title: 'Prekė pašalinta iš pirkinių sąrašo', body: (d, i) => `${d} ištrynė „${i}“ iš jūsų pirkinių sąrašo.` },
  ro: { title: 'Articol eliminat din lista ta de cumpărături', body: (d, i) => `${d} a șters „${i}” din lista ta de cumpărături.` },
  nl: { title: 'Artikel verwijderd van je boodschappenlijst', body: (d, i) => `${d} heeft "${i}" van je boodschappenlijst verwijderd.` },
  sv: { title: 'Vara borttagen från din inköpslista', body: (d, i) => `${d} tog bort "${i}" från din inköpslista.` },
  da: { title: 'Vare fjernet fra din indkøbsliste', body: (d, i) => `${d} slettede "${i}" fra din indkøbsliste.` },
  fi: { title: 'Tuote poistettu ostoslistaltasi', body: (d, i) => `${d} poisti tuotteen "${i}" ostoslistaltasi.` },
  pt: { title: 'Item removido da sua lista de compras', body: (d, i) => `${d} excluiu "${i}" da sua lista de compras.` },
};

/**
 * Notify the owner of one or more shopping list items that a family member
 * removed them. Like {@link sendFamilyDeletionNotification}, a single
 * notification lists every affected item, in the owner's own language.
 */
export async function sendFamilyShoppingDeletionNotification(
  ownerUserId: string,
  deleterName: string,
  itemNames: string | string[],
  extraData: Record<string, unknown> = {},
): Promise<void> {
  const names = (Array.isArray(itemNames) ? itemNames : [itemNames]).filter(Boolean);
  if (names.length === 0) return;

  const { data: settingsRow } = await supabase
    .from('user_settings')
    .select('language, notification_prefs')
    .eq('user_id', ownerUserId)
    .maybeSingle();

  if (!wantsFamilyNotifications(settingsRow?.notification_prefs)) return;

  const lang = resolveRecipientLanguage(settingsRow?.language);
  const t = FAMILY_SHOPPING_DELETION_TRANSLATIONS[lang] || FAMILY_SHOPPING_DELETION_TRANSLATIONS['en'];

  const localizedNames = translateProductNames(names, lang);
  const itemList = localizedNames.join(', ');

  await sendNotification(
    ownerUserId,
    'family_shopping_deleted',
    t.title,
    t.body(deleterName, itemList),
    { itemName: itemList, itemNames: localizedNames, itemCount: names.length, deletedBy: deleterName, ...extraData },
  );
}

/* ---------- scheduled helpers ---------- */

/**
 * No longer scheduled. Expiry alerts are queued on the device ahead of time so
 * they arrive with the app closed and in Holo's voice; re-registering this as a
 * cron job would notify the user about the same products twice a day.
 */
export async function sendExpiryWarnings(): Promise<number> {
  let sent = 0;

  const { data: users } = await supabase
    .from('user_settings')
    .select('user_id, days_before_expiry, notifications_enabled, language')
    .eq('notifications_enabled', true);

  if (!users) return 0;

  for (const u of users) {
    const daysAhead = u.days_before_expiry ?? 2;
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + daysAhead);
    const dateStr = targetDate.toISOString().split('T')[0];

    const { data: items } = await supabase
      .from('inventory_items')
      .select('name')
      .eq('user_id', u.user_id)
      .lte('expiration_date', dateStr)
      .gte('expiration_date', new Date().toISOString().split('T')[0])
      .limit(5);

    if (!items || items.length === 0) continue;

    const isToday = daysAhead === 0;
    const lang = (u.language || 'en').toLowerCase();

    const localizedNames = translateProductNames(items.map((i) => i.name), lang);
    const names = localizedNames.join(', ');

    const { title, body } = getExpiryNotificationText(lang, isToday, daysAhead, names);

    await sendNotification(
      u.user_id,
      isToday ? 'expiry_today' : 'expiry_warning',
      title,
      body,
      { itemNames: localizedNames },
    );
    sent++;
  }

  return sent;
}

/**
 * No longer scheduled, for the same reason as {@link sendExpiryWarnings}: meal
 * suggestions are queued on the device, grounded in a named product.
 */
export async function sendRecipeSuggestions(): Promise<number> {
  let sent = 0;

  const { data: users } = await supabase
    .from('user_settings')
    .select('user_id, notifications_enabled, language')
    .eq('notifications_enabled', true);

  if (!users) return 0;

  for (const u of users) {
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + 2);
    const dateStr = targetDate.toISOString().split('T')[0];

    const { count } = await supabase
      .from('inventory_items')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', u.user_id)
      .lte('expiration_date', dateStr)
      .gte('expiration_date', new Date().toISOString().split('T')[0]);

    if (!count || count < 2) continue;

    const lang = (u.language || 'en').toLowerCase();
    const t = RECIPE_SUGGESTION_TRANSLATIONS[lang] || RECIPE_SUGGESTION_TRANSLATIONS['en'];

    await sendNotification(u.user_id, 'recipe_suggestion', t.title, t.body(count), { expiringCount: count });
    sent++;
  }

  return sent;
}

/**
 * No longer scheduled. The reminder is queued on the device instead, so it
 * arrives at the hour the user picked in their own timezone rather than at one
 * instant worldwide; re-registering this as a cron job would send it twice.
 */
export async function sendShoppingReminders(): Promise<number> {
  let sent = 0;

  // Both switches have to be on: the master one, and the shopping reminder's own.
  const { data: users } = await supabase
    .from('user_settings')
    .select('user_id, notifications_enabled, language')
    .eq('notifications_enabled', true)
    .eq('notification_prefs->>shopping', 'true');

  if (!users) return 0;

  for (const u of users) {
    const { data: userLists } = await supabase
      .from('shopping_lists')
      .select('id')
      .eq('user_id', u.user_id);
    const listIds = (userLists || []).map((l: { id: any }) => l.id);
    if (listIds.length === 0) continue;

    const { count } = await supabase
      .from('shopping_list_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_checked', false)
      .in('shopping_list_id', listIds);

    if (!count || count === 0) continue;

    const lang = (u.language || 'en').toLowerCase();
    const t = SHOPPING_REMINDER_TRANSLATIONS[lang] || SHOPPING_REMINDER_TRANSLATIONS['en'];

    await sendNotification(u.user_id, 'shopping_reminder', t.title, t.body, { uncheckedCount: count });
    sent++;
  }

  return sent;
}
