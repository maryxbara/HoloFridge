/**
 * Holo's answer to a plan request in the chat (17 Nov 2026): one line in the
 * user's language and a card with the plan. The line names the source: the
 * Legram exercise library for training, Holo's recipe library for meals.
 */

import { buildMealWeek, matchMealTemplate, matchTraining, TRAINING } from './planLibrary.js';
import type { PlanAsk } from './planIntent.js';
import { buildSession } from './planSession.js';

/** One session for a named muscle group (25 Nov 2026). */
const SESSION: Record<string, string> = {
  en: 'One session for what you asked, from the Legram exercise library.',
  ua: 'Одне тренування під твій запит, з бібліотеки вправ Legram.',
  ru: 'Одна тренировка под твой запрос, из библиотеки упражнений Legram.',
  de: 'Eine Einheit für deine Anfrage, aus der Legram-Übungsbibliothek.',
  fr: 'Une séance pour ta demande, issue de la bibliothèque Legram.',
  es: 'Una sesión para lo que pediste, de la biblioteca de ejercicios de Legram.',
  it: 'Una sessione per la tua richiesta, dalla libreria di esercizi Legram.',
  pt: 'Uma sessão para o teu pedido, da biblioteca de exercícios Legram.',
  pl: 'Jeden trening pod Twoją prośbę, z biblioteki ćwiczeń Legram.',
  lt: 'Viena treniruotė pagal tavo prašymą, iš Legram pratimų bibliotekos.',
  nl: 'Eén training voor je vraag, uit de Legram-oefenbibliotheek.',
  sv: 'Ett pass för det du bad om, från Legrams övningsbibliotek.',
  da: 'Et træningspas til det, du bad om, fra Legrams øvelsesbibliotek.',
  fi: 'Yksi treeni pyyntösi mukaan, Legramin liikekirjastosta.',
  ro: 'Un antrenament pentru cererea ta, din biblioteca de exerciții Legram.',
};

const LINES: Record<string, { training: string; meals: string; none: string }> = {
  en: { training: 'This plan fits what you asked. From the Legram exercise library.', meals: 'A week that fits your target. Every meal is a recipe from Holo’s library.', none: 'I have no plan that fits that yet.' },
  ua: { training: 'Цей план відповідає вашому запиту. З бібліотеки вправ Legram.', meals: 'Тиждень під вашу ціль. Кожна страва з бібліотеки рецептів Holo.', none: 'Поки що немає плану, що підходить.' },
  ru: { training: 'Этот план подходит под ваш запрос. Из библиотеки упражнений Legram.', meals: 'Неделя под вашу цель. Каждое блюдо из библиотеки рецептов Holo.', none: 'Пока нет подходящего плана.' },
  de: { training: 'Dieser Plan passt zu deiner Anfrage. Aus der Legram-Übungsbibliothek.', meals: 'Eine Woche passend zu deinem Ziel. Jede Mahlzeit ist ein Rezept aus Holos Bibliothek.', none: 'Dafür habe ich noch keinen Plan.' },
  fr: { training: 'Ce plan correspond à votre demande. Issu de la bibliothèque d’exercices Legram.', meals: 'Une semaine adaptée à votre objectif. Chaque repas est une recette de la bibliothèque Holo.', none: 'Je n’ai pas encore de plan adapté.' },
  es: { training: 'Este plan encaja con lo que pediste. De la biblioteca de ejercicios de Legram.', meals: 'Una semana según tu objetivo. Cada comida es una receta de la biblioteca de Holo.', none: 'Aún no tengo un plan para eso.' },
  it: { training: 'Questo piano corrisponde alla tua richiesta. Dalla libreria di esercizi Legram.', meals: 'Una settimana per il tuo obiettivo. Ogni pasto è una ricetta della libreria Holo.', none: 'Non ho ancora un piano adatto.' },
  pt: { training: 'Este plano corresponde ao seu pedido. Da biblioteca de exercícios Legram.', meals: 'Uma semana para o seu objetivo. Cada refeição é uma receita da biblioteca Holo.', none: 'Ainda não tenho um plano adequado.' },
  pl: { training: 'Ten plan pasuje do Twojej prośby. Z biblioteki ćwiczeń Legram.', meals: 'Tydzień pod Twój cel. Każdy posiłek to przepis z biblioteki Holo.', none: 'Nie mam jeszcze pasującego planu.' },
  lt: { training: 'Šis planas atitinka jūsų prašymą. Iš Legram pratimų bibliotekos.', meals: 'Savaitė pagal jūsų tikslą. Kiekvienas patiekalas iš Holo receptų bibliotekos.', none: 'Tinkamo plano dar neturiu.' },
  nl: { training: 'Dit plan past bij je vraag. Uit de Legram-oefenbibliotheek.', meals: 'Een week die bij je doel past. Elke maaltijd is een recept uit Holo’s bibliotheek.', none: 'Daar heb ik nog geen plan voor.' },
  sv: { training: 'Den här planen passar det du bad om. Från Legrams övningsbibliotek.', meals: 'En vecka för ditt mål. Varje måltid är ett recept från Holos bibliotek.', none: 'Jag har ingen passande plan än.' },
  da: { training: 'Denne plan passer til det, du bad om. Fra Legrams øvelsesbibliotek.', meals: 'En uge til dit mål. Hvert måltid er en opskrift fra Holos bibliotek.', none: 'Jeg har ingen passende plan endnu.' },
  fi: { training: 'Tämä ohjelma sopii pyyntöösi. Legramin liikekirjastosta.', meals: 'Viikko tavoitteesi mukaan. Jokainen ateria on resepti Holon kirjastosta.', none: 'Minulla ei vielä ole sopivaa suunnitelmaa.' },
  ro: { training: 'Acest plan se potrivește cererii tale. Din biblioteca de exerciții Legram.', meals: 'O săptămână pentru obiectivul tău. Fiecare masă e o rețetă din biblioteca Holo.', none: 'Încă nu am un plan potrivit.' },
};

export async function planReply(
  ask: PlanAsk,
  language: string,
  readRecipes: () => Promise<any[]>,
  /** Recipe titles in the reader's language, by recipe id (25 Nov 2026: titles showed in English). */
  translateTitles?: (ids: string[]) => Promise<Map<string, string>>,
) {
  const l = LINES[language] ?? LINES.en;
  if (ask.kind === 'training' && ask.single && ask.focus) {
    const plan = buildSession({ focus: ask.focus, goal: ask.goal, level: ask.level, place: ask.place });
    if (plan) {
      return {
        mode: 'inventory_help',
        message: SESSION[language] ?? SESSION.en,
        cards: [{ type: 'training_plan', plan, source: TRAINING.source, asked: { goal: ask.goal, level: ask.level, days: 1, place: ask.place, focus: ask.focus } }],
        actions: [],
      };
    }
  }
  if (ask.kind === 'training') {
    const plan = matchTraining(ask);
    if (!plan) return { mode: 'inventory_help', message: l.none, cards: [], actions: [] };
    return {
      mode: 'inventory_help',
      message: l.training,
      cards: [{ type: 'training_plan', plan, source: TRAINING.source, asked: { goal: ask.goal, level: ask.level, days: ask.days, place: ask.place } }],
      actions: [],
    };
  }
  const template = matchMealTemplate(ask);
  const week = buildMealWeek(template, await readRecipes());
  if (!week.days.some((d) => d.meals.some((m) => m.recipe))) return { mode: 'inventory_help', message: l.none, cards: [], actions: [] };
  if (translateTitles && language !== 'en') {
    const ids = [...new Set(week.days.flatMap((d) => d.meals.map((m) => m.recipe?.id).filter(Boolean) as string[]))];
    const titles = await translateTitles(ids).catch(() => new Map<string, string>());
    for (const d of week.days) for (const m of d.meals) if (m.recipe && titles.get(m.recipe.id)) m.recipe.title = titles.get(m.recipe.id)!;
  }
  return { mode: 'inventory_help', message: l.meals, cards: [{ type: 'meal_plan', week }], actions: [] };
}
