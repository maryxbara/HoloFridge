/**
 * Localized guard copy.
 *
 * Both guards answer the user directly instead of reaching a model, so they are
 * the two places in chat where the reply is written by us rather than generated
 * in the user's language. Sending the English string to someone who wrote in
 * Ukrainian reads as a broken app even when the guard decided correctly, so the
 * copy is keyed by the language detected from their own message.
 *
 * `en` is the fallback for a language we cannot place, and for anything outside
 * `SUPPORTED_LANGUAGES`.
 */

import { detectLanguage, type SupportedLanguageCode } from './languageDetection.js';

type LocalizedCopy = Record<SupportedLanguageCode, string>;

const OFF_TOPIC_COPY: LocalizedCopy = {
  en:
    "I'm here for cooking, recipes, kitchen tips, storage, allergies, and shopping lists. " +
    'Want help with a meal idea, using what you have, or smart storage tips?',
  ua:
    'Я тут для готування, рецептів, кухонних порад, зберігання, алергій і списків покупок. ' +
    'Хочете допомогу з ідеєю страви, використанням того, що вже є, або порадами щодо зберігання?',
  ru:
    'Я здесь для готовки, рецептов, кухонных советов, хранения, аллергий и списков покупок. ' +
    'Хотите помощь с идеей блюда, использованием того, что уже есть, или советами по хранению?',
  lt:
    'Aš čia dėl gaminimo, receptų, virtuvės patarimų, produktų laikymo, alergijų ir pirkinių sąrašų. ' +
    'Gal padėti sugalvoti patiekalą, sunaudoti tai, ką turite, arba patarti dėl laikymo?',
  pl:
    'Jestem tu od gotowania, przepisów, porad kuchennych, przechowywania, alergii i list zakupów. ' +
    'Pomóc w pomyśle na posiłek, w wykorzystaniu tego, co masz, albo w przechowywaniu?',
  de:
    'Ich bin für Kochen, Rezepte, Küchentipps, Lagerung, Allergien und Einkaufslisten da. ' +
    'Soll ich bei einer Gerichtidee helfen, bei dem, was du schon hast, oder bei der Lagerung?',
  ro:
    'Sunt aici pentru gătit, rețete, sfaturi de bucătărie, păstrarea alimentelor, alergii și liste de cumpărături. ' +
    'Vrei ajutor cu o idee de fel de mâncare, cu ce ai deja în frigider sau cu păstrarea alimentelor?',
  it:
    'Sono qui per cucina, ricette, consigli in cucina, conservazione, allergie e liste della spesa. ' +
    "Ti aiuto con un'idea per un piatto, con quello che hai già o con la conservazione?",
  fr:
    'Je suis là pour la cuisine, les recettes, les astuces, la conservation, les allergies et les listes de courses. ' +
    "Je t'aide avec une idée de plat, avec ce que tu as déjà, ou avec la conservation ?",
  es:
    'Estoy aquí para cocina, recetas, consejos de cocina, conservación, alergias y listas de la compra. ' +
    '¿Te ayudo con una idea de plato, con lo que ya tienes o con la conservación?',
  nl:
    'Ik ben er voor koken, recepten, keukentips, bewaren, allergieën en boodschappenlijstjes. ' +
    'Wil je hulp met een maaltijdidee, met wat je al hebt, of met bewaren?',
  sv:
    'Jag finns här för matlagning, recept, kökstips, förvaring, allergier och inköpslistor. ' +
    'Vill du ha hjälp med en middagsidé, med det du redan har, eller med förvaring?',
  da:
    'Jeg er her til madlavning, opskrifter, køkkentips, opbevaring, allergier og indkøbslister. ' +
    'Skal jeg hjælpe med en idé til et måltid, med det du har, eller med opbevaring?',
  fi:
    'Olen täällä ruoanlaittoa, reseptejä, keittiövinkkejä, säilytystä, allergioita ja ostoslistoja varten. ' +
    'Autanko ruokaidean kanssa, sen kanssa mitä sinulla on, vai säilytyksessä?',
  pt:
    'Estou aqui para cozinha, receitas, dicas de cozinha, conservação, alergias e listas de compras. ' +
    'Quer ajuda com uma ideia de prato, com o que já tem, ou com conservação?',
};

const MODERATED_COPY: LocalizedCopy = {
  en:
    "I can't help with that. If you want, I can suggest a calming cooking activity—" +
    'like a simple tea or a quick snack. Want a gentle recipe?',
  ua:
    'З цим я не допоможу. Якщо хочете, можу запропонувати щось спокійне на кухні — ' +
    'простий чай або швидкий перекус. Хочете легкий рецепт?',
  ru:
    'С этим я не помогу. Если хотите, могу предложить что-то спокойное на кухне — ' +
    'простой чай или быстрый перекус. Хотите лёгкий рецепт?',
  lt:
    'Su tuo negaliu padėti. Jei nori, galiu pasiūlyti ką nors ramaus virtuvėje — ' +
    'paprastą arbatą ar greitą užkandį. Nori lengvo recepto?',
  pl:
    'Z tym nie pomogę. Jeśli chcesz, mogę zaproponować coś spokojnego w kuchni — ' +
    'prostą herbatę albo szybką przekąskę. Chcesz łagodny przepis?',
  de:
    'Dabei kann ich nicht helfen. Wenn du magst, schlage ich etwas Ruhiges in der Küche vor — ' +
    'einen einfachen Tee oder einen schnellen Snack. Möchtest du ein sanftes Rezept?',
  ro:
    'Cu asta nu te pot ajuta. Dacă vrei, îți pot propune ceva liniștitor în bucătărie — ' +
    'un ceai simplu sau o gustare rapidă. Vrei o rețetă ușoară?',
  it:
    'Con questo non posso aiutarti. Se vuoi, posso proporti qualcosa di tranquillo in cucina — ' +
    'un tè semplice o uno spuntino veloce. Vuoi una ricetta leggera?',
  fr:
    "Je ne peux pas t'aider avec ça. Si tu veux, je peux te proposer quelque chose de calme en cuisine — " +
    'un thé simple ou un en-cas rapide. Tu veux une recette douce ?',
  es:
    'Con eso no puedo ayudarte. Si quieres, puedo proponerte algo tranquilo en la cocina: ' +
    'un té sencillo o un tentempié rápido. ¿Quieres una receta suave?',
  nl:
    'Daar kan ik niet mee helpen. Als je wil, stel ik iets rustigs in de keuken voor — ' +
    'een simpele thee of een snelle snack. Wil je een zacht recept?',
  sv:
    'Det kan jag inte hjälpa till med. Om du vill kan jag föreslå något lugnt i köket — ' +
    'en enkel kopp te eller ett snabbt mellanmål. Vill du ha ett milt recept?',
  da:
    'Det kan jeg ikke hjælpe med. Hvis du vil, kan jeg foreslå noget roligt i køkkenet — ' +
    'en simpel kop te eller en hurtig snack. Vil du have en nem opskrift?',
  fi:
    'Tässä en voi auttaa. Jos haluat, voin ehdottaa jotain rauhallista keittiössä — ' +
    'yksinkertaisen teen tai nopean välipalan. Haluatko helpon reseptin?',
  pt:
    'Com isso não posso ajudar. Se quiser, posso sugerir algo calmo na cozinha — ' +
    'um chá simples ou um snack rápido. Quer uma receita suave?',
};

/**
 * Spoken redirect for the realtime voice path.
 *
 * Kept separate from `OFF_TOPIC_COPY` rather than shared: this line is spoken
 * aloud and carries the chattier "kitchen buddy" persona the voice surface has
 * always used, and it should not silently change into the chat wording just
 * because both are now localized from one module.
 */
const VOICE_OFF_TOPIC_COPY: LocalizedCopy = {
  en:
    "I'm your kitchen buddy—recipes, storage, shopping lists, nutrition, and allergy-safe swaps. " +
    'Want a meal idea, use-what-you-have recipe, or storage tip?',
  ua:
    'Я твій кухонний помічник — рецепти, зберігання, списки покупок, харчування та заміни без алергенів. ' +
    'Хочеш ідею страви, рецепт із того, що вже є, або пораду щодо зберігання?',
  ru:
    'Я твой кухонный помощник — рецепты, хранение, списки покупок, питание и замены без аллергенов. ' +
    'Хочешь идею блюда, рецепт из того, что есть, или совет по хранению?',
  lt:
    'Esu tavo virtuvės draugas — receptai, laikymas, pirkinių sąrašai, mityba ir alergijoms saugūs pakaitai. ' +
    'Nori patiekalo idėjos, recepto iš to, ką turi, ar patarimo dėl laikymo?',
  pl:
    'Jestem twoim kuchennym kumplem — przepisy, przechowywanie, listy zakupów, odżywianie i zamienniki bez alergenów. ' +
    'Chcesz pomysł na posiłek, przepis z tego, co masz, albo wskazówkę o przechowywaniu?',
  de:
    'Ich bin dein Küchenkumpel — Rezepte, Lagerung, Einkaufslisten, Ernährung und allergikerfreundliche Alternativen. ' +
    'Willst du eine Gerichtidee, ein Rezept aus dem, was du hast, oder einen Lagerungstipp?',
  ro:
    'Sunt prietenul tău din bucătărie — rețete, păstrare, liste de cumpărături, nutriție și înlocuitori fără alergeni. ' +
    'Vrei o idee de fel de mâncare, o rețetă din ce ai sau un sfat de păstrare?',
  it:
    'Sono il tuo amico in cucina — ricette, conservazione, liste della spesa, nutrizione e sostituti senza allergeni. ' +
    "Vuoi un'idea per un piatto, una ricetta con quello che hai o un consiglio sulla conservazione?",
  fr:
    'Je suis ton copain de cuisine — recettes, conservation, listes de courses, nutrition et substituts sans allergènes. ' +
    'Tu veux une idée de plat, une recette avec ce que tu as, ou un conseil de conservation ?',
  es:
    'Soy tu compañero de cocina: recetas, conservación, listas de la compra, nutrición y sustitutos sin alérgenos. ' +
    '¿Quieres una idea de plato, una receta con lo que tienes o un consejo de conservación?',
  nl:
    'Ik ben je keukenvriend — recepten, bewaren, boodschappenlijstjes, voeding en allergeenvrije alternatieven. ' +
    'Wil je een maaltijdidee, een recept met wat je hebt, of een bewaartip?',
  sv:
    'Jag är din kökskompis — recept, förvaring, inköpslistor, näring och allergivänliga byten. ' +
    'Vill du ha en middagsidé, ett recept på det du har, eller ett förvaringstips?',
  da:
    'Jeg er din køkkenven — opskrifter, opbevaring, indkøbslister, ernæring og allergivenlige erstatninger. ' +
    'Vil du have en idé til et måltid, en opskrift på det du har, eller et opbevaringstip?',
  fi:
    'Olen keittiökaverisi — reseptit, säilytys, ostoslistat, ravitsemus ja allergiaystävälliset vaihdot. ' +
    'Haluatko ruokaidean, reseptin siitä mitä sinulla on, vai säilytysvinkin?',
  pt:
    'Sou o teu companheiro de cozinha — receitas, conservação, listas de compras, nutrição e substituições sem alergénios. ' +
    'Queres uma ideia de prato, uma receita com o que tens, ou uma dica de conservação?',
};

function localize(copy: LocalizedCopy, message: string): string {
  return copy[detectLanguage(message)] ?? copy.en;
}

/** Off-topic redirect copy, in the language of the message that triggered it. */
export function offTopicMessage(message: string): string {
  return localize(OFF_TOPIC_COPY, message);
}

/** Moderation copy, in the language of the message that triggered it. */
export function moderatedMessage(message: string): string {
  return localize(MODERATED_COPY, message);
}

/** Spoken off-topic copy, in the language of the utterance that triggered it. */
export function voiceOffTopicMessage(message: string): string {
  return localize(VOICE_OFF_TOPIC_COPY, message);
}

// Export for tests
export const __test_only__ = { OFF_TOPIC_COPY, MODERATED_COPY, VOICE_OFF_TOPIC_COPY };
