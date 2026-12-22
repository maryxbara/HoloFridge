/**
 * Localized Holo chat copy for the answers we produce without a model.
 *
 * Shared by the controller (the guest reply, which is decided before any
 * pipeline runs) and by the main chat service (the last-resort apology on both
 * the free and the premium path). It lives here so there is exactly one copy
 * table and one language-normalizing rule rather than a copy per caller.
 */

export type HoloUiLang =
  | "en"
  | "ua"
  | "uk"
  | "ru"
  | "lt"
  | "pl"
  | "de"
  | "ro"
  | "it"
  | "fr"
  | "es"
  | "nl"
  | "sv"
  | "da"
  | "fi"
  | "pt";

export function normalizeLangCode(lang: string): string {
  const code = String(lang || "en").trim().toLowerCase();
  // Handle region variants like "ua-UA", "uk_UA"
  return code.split(/[-_]/)[0] || "en";
}

export function normalizeHoloUiLang(lang: string): HoloUiLang {
  const base = normalizeLangCode(lang);
  if (base === "uk" || base === "ua") return base as HoloUiLang;
  const two = base.slice(0, 2);
  if (
    two === "en" ||
    two === "ua" ||
    two === "ru" ||
    two === "lt" ||
    two === "pl" ||
    two === "de" ||
    two === "ro" ||
    two === "it" ||
    two === "fr" ||
    two === "es" ||
    two === "nl" ||
    two === "sv" ||
    two === "da" ||
    two === "fi" ||
    two === "pt"
  ) {
    return two as HoloUiLang;
  }
  return "en";
}

export const HOLO_FALLBACK_COPY: Record<
  HoloUiLang,
  {
    /**
     * Shown when we could not produce an answer at all. Deliberately never asks
     * the user to rephrase — a formatting failure is our problem, not theirs.
     */
    serverError: string;
    /** Shown when a limit stopped the AI call or the AI service failed. */
    limitReached: string;
    guestMessage: string;
    guestCardTitle: string;
    guestSteps: [string, string, string];
    signInLabel: string;
  }
> = {
  en: {
    serverError: "Something went wrong on my side — try once more.",
    limitReached: "I've used up my limit for now; it renews after a while, so ask me again a bit later.",
    guestMessage: "Please sign in to get personalized suggestions based on your fridge contents!",
    guestCardTitle: "Sign in for better experience",
    guestSteps: [
      "Sign in or create an account",
      "Add items to your inventory",
      "Ask me for recipes, storage tips, or shopping lists!",
    ],
    signInLabel: "Sign In",
  },
  ua: {
    serverError: "Щось пішло не так на моєму боці — спробуйте ще раз.",
    limitReached: "Мій ліміт поки що вичерпано; він оновиться згодом, тож запитайте мене трохи пізніше.",
    guestMessage: "Увійдіть, щоб отримувати персональні поради на основі вмісту вашого холодильника!",
    guestCardTitle: "Увійдіть для кращого досвіду",
    guestSteps: [
      "Увійдіть або створіть обліковий запис",
      "Додайте продукти до інвентарю",
      "Питайте мене про рецепти, зберігання або список покупок!",
    ],
    signInLabel: "Увійти",
  },
  uk: {
    serverError: "Щось пішло не так на моєму боці — спробуйте ще раз.",
    limitReached: "Мій ліміт поки що вичерпано; він оновиться згодом, тож запитайте мене трохи пізніше.",
    guestMessage: "Увійдіть, щоб отримувати персональні поради на основі вмісту вашого холодильника!",
    guestCardTitle: "Увійдіть для кращого досвіду",
    guestSteps: [
      "Увійдіть або створіть обліковий запис",
      "Додайте продукти до інвентарю",
      "Питайте мене про рецепти, зберігання або список покупок!",
    ],
    signInLabel: "Увійти",
  },
  ru: {
    serverError: "Что-то пошло не так на моей стороне — попробуйте ещё раз.",
    limitReached: "Мой лимит пока исчерпан; он обновится через некоторое время, так что спросите меня чуть позже.",
    guestMessage: "Войдите, чтобы получать персональные советы на основе содержимого вашего холодильника!",
    guestCardTitle: "Войдите для лучшего опыта",
    guestSteps: [
      "Войдите или создайте аккаунт",
      "Добавьте продукты в инвентарь",
      "Спросите меня про рецепты, хранение или список покупок!",
    ],
    signInLabel: "Войти",
  },
  lt: {
    serverError: "Kai kas nutiko mano pusėje — pabandykite dar kartą.",
    limitReached: "Mano limitas kol kas išnaudotas; jis atsinaujins po kurio laiko, tad paklauskite manęs šiek tiek vėliau.",
    guestMessage: "Prisijunkite, kad gautumėte asmeninius pasiūlymus pagal jūsų šaldytuvo turinį!",
    guestCardTitle: "Prisijunkite geresnei patirčiai",
    guestSteps: [
      "Prisijunkite arba susikurkite paskyrą",
      "Pridėkite produktus į inventorių",
      "Klauskite apie receptus, laikymą ar pirkinių sąrašą!",
    ],
    signInLabel: "Prisijungti",
  },
  pl: {
    serverError: "Coś poszło nie tak po mojej stronie — spróbuj jeszcze raz.",
    limitReached: "Mój limit na razie się wyczerpał; odnowi się za jakiś czas, więc zapytaj mnie trochę później.",
    guestMessage: "Zaloguj się, aby otrzymywać spersonalizowane sugestie na podstawie zawartości lodówki!",
    guestCardTitle: "Zaloguj się dla lepszego doświadczenia",
    guestSteps: [
      "Zaloguj się lub utwórz konto",
      "Dodaj produkty do swojej spiżarni",
      "Zapytaj o przepisy, przechowywanie lub listę zakupów!",
    ],
    signInLabel: "Zaloguj się",
  },
  de: {
    serverError: "Bei mir ist etwas schiefgelaufen — versuche es noch einmal.",
    limitReached: "Ich habe mein Limit für den Moment aufgebraucht; es erneuert sich nach einer Weile, also frag mich etwas später noch einmal.",
    guestMessage: "Bitte melde dich an, um personalisierte Vorschläge basierend auf deinem Kühlschrankinhalt zu erhalten!",
    guestCardTitle: "Für ein besseres Erlebnis anmelden",
    guestSteps: [
      "Anmelden oder Konto erstellen",
      "Artikel zu deinem Inventar hinzufügen",
      "Frag mich nach Rezepten, Lagerung oder Einkaufslisten!",
    ],
    signInLabel: "Anmelden",
  },
  ro: {
    serverError: "Ceva a mers prost la mine — încearcă din nou.",
    limitReached: "Mi-am folosit limita deocamdată; se reînnoiește după un timp, așa că întreabă-mă puțin mai târziu.",
    guestMessage: "Autentifică-te pentru sugestii personalizate bazate pe conținutul frigiderului tău!",
    guestCardTitle: "Autentifică-te pentru o experiență mai bună",
    guestSteps: [
      "Autentifică-te sau creează un cont",
      "Adaugă produse în inventar",
      "Întreabă-mă despre rețete, depozitare sau lista de cumpărături!",
    ],
    signInLabel: "Autentificare",
  },
  it: {
    serverError: "Qualcosa è andato storto da parte mia — riprova.",
    limitReached: "Per ora ho esaurito il mio limite; si rinnova tra un po', quindi riprova a chiedermi più tardi.",
    guestMessage: "Accedi per ottenere suggerimenti personalizzati in base al contenuto del tuo frigo!",
    guestCardTitle: "Accedi per un'esperienza migliore",
    guestSteps: [
      "Accedi o crea un account",
      "Aggiungi prodotti al tuo inventario",
      "Chiedimi ricette, consigli di conservazione o liste della spesa!",
    ],
    signInLabel: "Accedi",
  },
  fr: {
    serverError: "Quelque chose s’est mal passé de mon côté — réessaie.",
    limitReached: "J’ai épuisé ma limite pour le moment ; elle se renouvelle après un certain temps, alors redemande-moi un peu plus tard.",
    guestMessage: "Connecte-toi pour obtenir des suggestions personnalisées basées sur le contenu de ton frigo !",
    guestCardTitle: "Connecte-toi pour une meilleure expérience",
    guestSteps: [
      "Connecte-toi ou crée un compte",
      "Ajoute des produits à ton inventaire",
      "Demande-moi des recettes, du stockage ou une liste de courses !",
    ],
    signInLabel: "Se connecter",
  },
  es: {
    serverError: "Algo ha fallado por mi parte: inténtalo otra vez.",
    limitReached: "He agotado mi límite por ahora; se renueva al cabo de un rato, así que vuelve a preguntarme un poco más tarde.",
    guestMessage: "Inicia sesión para recibir sugerencias personalizadas basadas en lo que tienes en la nevera.",
    guestCardTitle: "Inicia sesión para una mejor experiencia",
    guestSteps: [
      "Inicia sesión o crea una cuenta",
      "Añade artículos a tu inventario",
      "Pregúntame por recetas, conservación o listas de compra.",
    ],
    signInLabel: "Iniciar sesión",
  },
  nl: {
    serverError: "Er ging iets mis aan mijn kant — probeer het nog eens.",
    limitReached: "Ik heb mijn limiet voor nu opgebruikt; die wordt na een tijdje vernieuwd, dus vraag het me straks nog eens.",
    guestMessage: "Log in voor persoonlijke suggesties op basis van wat er in je koelkast ligt.",
    guestCardTitle: "Log in voor een betere ervaring",
    guestSteps: [
      "Log in of maak een account aan",
      "Voeg producten toe aan je voorraad",
      "Vraag me om recepten, bewaartips of een boodschappenlijst",
    ],
    signInLabel: "Inloggen",
  },
  sv: {
    serverError: "Något gick fel på min sida — försök en gång till.",
    limitReached: "Jag har använt upp min kvot för tillfället; den förnyas efter en stund, så fråga mig igen lite senare.",
    guestMessage: "Logga in för personliga förslag utifrån vad du har i kylen.",
    guestCardTitle: "Logga in för en bättre upplevelse",
    guestSteps: [
      "Logga in eller skapa ett konto",
      "Lägg till varor i ditt lager",
      "Fråga mig om recept, förvaringstips eller inköpslistor",
    ],
    signInLabel: "Logga in",
  },
  da: {
    serverError: "Noget gik galt hos mig — prøv en gang til.",
    limitReached: "Jeg har brugt min kvote op for nu; den fornyes efter et stykke tid, så spørg mig igen lidt senere.",
    guestMessage: "Log ind for personlige forslag ud fra det, du har i køleskabet.",
    guestCardTitle: "Log ind for en bedre oplevelse",
    guestSteps: [
      "Log ind eller opret en konto",
      "Tilføj varer til dit lager",
      "Spørg mig om opskrifter, opbevaringstips eller indkøbslister",
    ],
    signInLabel: "Log ind",
  },
  fi: {
    serverError: "Jokin meni pieleen minun päässäni — kokeile vielä kerran.",
    limitReached: "Kiintiöni on toistaiseksi käytetty; se uusiutuu jonkin ajan kuluttua, joten kysy minulta uudelleen vähän myöhemmin.",
    guestMessage: "Kirjaudu sisään, niin saat ehdotuksia jääkaappisi sisällön perusteella.",
    guestCardTitle: "Kirjaudu sisään parempaa kokemusta varten",
    guestSteps: [
      "Kirjaudu sisään tai luo tili",
      "Lisää tuotteita varastoosi",
      "Kysy minulta reseptejä, säilytysvinkkejä tai ostoslistaa",
    ],
    signInLabel: "Kirjaudu sisään",
  },
  pt: {
    serverError: "Algo deu errado do meu lado — tente mais uma vez.",
    limitReached: "Usei todo o meu limite por agora; ele se renova depois de um tempo, então me pergunte de novo um pouco mais tarde.",
    guestMessage: "Entre na sua conta para receber sugestões personalizadas com base no que há na sua geladeira.",
    guestCardTitle: "Entre para uma experiência melhor",
    guestSteps: [
      "Entre ou crie uma conta",
      "Adicione produtos ao seu inventário",
      "Peça receitas, dicas de armazenamento ou listas de compras",
    ],
    signInLabel: "Entrar",
  },
};

/**
 * Last-resort response when we could not produce an answer — the AI path failed
 * and so did the deterministic pipeline. Apologizes without ever asking the user
 * to reword their question: a formatting failure is our problem, not theirs.
 */
export function createServerErrorResponse(language: string): {
  mode: "inventory_help";
  message_short: string;
  grounding: { used_from_inventory: string[]; expiring_soon_used: string[]; missing_items: string[] };
  cards: any[];
  actions: Array<{ type: string; label: string; params: Record<string, unknown> }>;
} {
  const copy = HOLO_FALLBACK_COPY[normalizeHoloUiLang(language)];
  return {
    mode: "inventory_help" as const,
    message_short: copy.serverError,
    grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
    cards: [],
    actions: []
  };
}

/**
 * Holo's answer when a limit stopped the AI call or the AI service failed. The
 * scoped chats show `message`, the main chat `message_short`; both carry it.
 */
export function createLimitReachedResponse(language: string) {
  const message = HOLO_FALLBACK_COPY[normalizeHoloUiLang(language)].limitReached;
  return {
    mode: "inventory_help" as const,
    message,
    message_short: message,
    grounding: { used_from_inventory: [] as string[], expiring_soon_used: [] as string[], missing_items: [] as string[] },
    cards: [] as never[],
    actions: [] as never[],
  };
}

/**
 * Create a guest fallback response
 */
export function createGuestFallbackResponse(language: string) {
  const copy = HOLO_FALLBACK_COPY[normalizeHoloUiLang(language)];
  return {
    mode: "inventory_help" as const,
    message_short: copy.guestMessage,
    grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
    cards: [{
      type: "inventory_help" as const,
      title: copy.guestCardTitle,
      steps_short: copy.guestSteps,
      detected_intent: "guest_user"
    }],
    actions: [{
      type: "open_screen" as const,
      label: copy.signInLabel,
      params: { screen: "auth" }
    }]
  };
}
