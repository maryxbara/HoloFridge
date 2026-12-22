/**
 * "Give me a training plan" / "a meal plan for 1800 kcal" in the chat (17 Nov
 * 2026). Words, not a model: the 15 app languages, the few words people use
 * for a plan, its days, place, goal and level. Anything unclear gets the
 * plan's sensible default, and the answer says what was assumed.
 */

import type { Goal, Level, Place } from './planLibrary.js';
import { detectFocus, isSingleSession, type Focus } from './planSession.js';

/** A workout word: with a muscle group it is a session ask ("back workout", "тренування для спини"). */
const WORKOUT = /workout|training|exercise|тренуван|тренуванн|тренировк|вправ|упражнен|training|übung|entraînement|séance|exercice|entrenamiento|ejercicio|treino|exercício|allenamento|eserciz|trening|ćwiczen|treniruot|pratim|oefening|träning|övning|træning|øvelse|treeni|liike|antrenament|exerci[tț]i/i;

const TRAINING = /(training|workout|exercise|gym|fitness)\s*(plan|program|programme|routine|split)|plano?\s*(de\s*)?(entrenamiento|treino|entraînement|allenamento)|programme d.entra|план[а-яіїє]*\s*(тренув|трен|занять|вправ)|програм[а-яіїє]*\s*тренув|тренувальн[а-яіїє]*\s*план|план\s*тренировок|программ[а-я]*\s*тренировок|trainingsplan|trainingsprogramm|plan treningow|program treningow|treniruoči[uų]\s*plan|trening(s)?plan|treeni(ohjelma|suunnitelma)|plan de antrenament|schema d.allenamento|trainingsschema/i;
const MEALS = /(meal|diet|eating|nutrition)\s*plan|plano?\s*(de\s*)?(comidas|refeições|repas|alimentação|alimentar|pasti)|план[а-яіїє]*\s*(харчуван|харч|питани|раціон)|раціон|рацион|ernährungsplan|essensplan|plan (posiłków|żywieniowy)|mitybos plan|maaltijdplan|madplan|kostplan|ateriasuunnitelma|ruokavalio|plan de mese|plan alimentar|piano (alimentare|pasti)/i;

const GOALS: [Goal, RegExp][] = [
  ['mobility', /mobility|stretch|flexib|мобільн|розтяж|растяж|mobilit|dehn|étire|estira|allung|rozciąg|tamp|venyt|întinder/i],
  ['fat_loss', /lose|fat|weight loss|cut|схуд|жир|похуд|abnehm|perdre|perder|dimagr|schudn|liek|laihd|slăb|afvallen|tabe|gå ned/i],
  ['strength', /strength|strong|stronger|сил|kraft|force|fuerza|forza|siła|jėg|styrk|voim|forț|kracht/i],
  ['muscle', /muscle|mass|bulk|hypertroph|м[’'ʼ]?яз|мышц|маса|масс|muskel|muscul|musco|mięśn|raumen|lihas|mușch|spier|muskl/i],
];
const LEVELS: [Level, RegExp][] = [
  ['advanced', /advanced|experienced|pro\b|просунут|досвідчен|продвинут|fortgeschritten|avancé|avanzad|esperto|zaawansow|paženg|vana|avansat|gevorderd|erfaren|edistyn/i],
  ['intermediate', /intermediate|середн|средн|mittel|intermédiaire|intermedi|średni|vidutin|medel|keskitas|mellemniveau|gemiddeld/i],
  ['beginner', /beginner|newbie|start|початків|новач|начина|anfänger|débutant|principiante|początkuj|pradedanč|nybörjar|aloitt|începăt|beginner|nybegynder/i],
];
const PLACES: [Place, RegExp][] = [
  ['gym', /gym|спортзал|зал\b|тренажер|fitnessstudio|salle|gimnasio|palestra|siłowni|sporto salė|gym|kuntosal|sală|sportschool|fitnesscenter/i],
  ['dumbbells', /dumbbell|kettlebell|гантел|гир|hantel|haltère|mancuern|manubri|hantl|hantel|käsipaino|gantere|halter|håndvægt/i],
  ['bodyweight', /no equipment|bodyweight|at home|home|вдома|без інвентар|дома|без инвентар|zu hause|ohne gerät|à la maison|en casa|em casa|a casa|w domu|namuose|hemma|kotona|acasă|thuis|hjemme/i],
];

export interface PlanAsk {
  kind: 'training' | 'meals';
  goal: Goal | null;
  level: Level | null;
  place: Place | null;
  days: number | null;
  kcal: number | null;
  diet: string | null;
  meals: number | null;
  /** A muscle group the person named (back, chest…). */
  focus: Focus | null;
  /** One session rather than a weekly programme. */
  single: boolean;
}

function days(text: string): number | null {
  const m = text.match(/\b([2-6])\s*(x|×|times|days?|дн|дні|раз|tage?|jours|días|dias|giorni|dni|dien|dagar|dage|päivä|zile|dagen)/i) ?? text.match(/\b([2-6])\s*(\/|per|a|на)\s*(week|тиждень|неделю|woche|semaine|semana|settimana|tydzień|savaitę|vecka|uge|viikko|săptămână|week)/i);
  return m ? Number(m[1]) : null;
}

export function detectPlanAsk(text: string): PlanAsk | null {
  const t = String(text ?? '');
  const focus = detectFocus(t);
  const isTraining = TRAINING.test(t) || (focus !== null && WORKOUT.test(t));
  const isMeals = !isTraining && MEALS.test(t);
  if (!isTraining && !isMeals) return null;
  const find = <T>(list: [T, RegExp][]) => list.find(([, re]) => re.test(t))?.[0] ?? null;
  const kcal = t.match(/(\d{4})\s*(kcal|ккал|cal|калор|kalor|kcal)/i);
  const diet = /vegan|веган|végan|wegań/i.test(t)
    ? 'vegan'
    : /vegetarian|вегетар|végétar|wegetar|vegetar|kasvis/i.test(t)
      ? 'vegetarian'
      : /pescatar|пескат|fish only|риб/i.test(t)
        ? 'pescatarian'
        : /protein|білк|белк|eiweiß|eiwit|protéin|proteín|białk|baltym|proteiin/i.test(t)
          ? 'high_protein'
          : null;
  return {
    kind: isTraining ? 'training' : 'meals',
    goal: find(GOALS),
    level: find(LEVELS),
    place: find(PLACES),
    days: days(t),
    kcal: kcal ? Number(kcal[1]) : null,
    diet,
    focus: isTraining ? focus : null,
    single: isTraining ? isSingleSession(t, focus) && focus !== null : false,
    meals: /snack|перекус|закуск|snacks?|collation|merienda|spuntino|przekąsk/i.test(t) ? 4 : null,
  };
}
