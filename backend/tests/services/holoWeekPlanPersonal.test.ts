/**
 * Tests for which meal-plan requests are answered from the base and which are
 * written for the user personally.
 *
 * This is the flag that decides whether a plan costs a database read or
 * twenty-one model calls billed against the user's monthly allowance, so it is
 * tested from both sides: an ordinary imperative request must reach the base,
 * and an explicit request for something written personally must not be talked
 * out of it. Both directions are checked in every language the app speaks,
 * because the marker list is one flat list read against all fifteen.
 */

import { detectWeekPlanRequest } from '../../src/services/holoWeekPlanService';

/** A fixed Wednesday, so a request naming no day has a known starting point. */
const WEDNESDAY = new Date(2026, 7, 19, 12, 0, 0);

function personalFor(message: string): boolean {
  const request = detectWeekPlanRequest(message, WEDNESDAY);
  // A message that is not read as a plan request at all would make the flag
  // vacuously false and the test meaningless.
  expect(request).not.toBeNull();
  return request!.personal;
}

describe('an ordinary plan request is served from the base', () => {
  it('does not read "for me" as a request to write the plan from scratch', () => {
    // Both observed on device: the "me" says who is asking, not that every
    // meal has to be written. Before this, each of these skipped the base
    // entirely and billed a full generated week.
    expect(personalFor('Create for me meal week plan')).toBe(false);
    expect(personalFor('Створи для мене план харчування на тиждень.')).toBe(false);
  });

  it('does not read the bare "for me" of any language as personal', () => {
    const plain = [
      'Create for me meal week plan',
      'Give me a meal plan for myself',
      'Створи для мене план харчування на тиждень',
      'Составь для меня план питания на неделю',
      'Zrób dla mnie jadłospis na tydzień',
      'Erstelle für mich einen Wochenplan',
      'Fă pentru mine un plan de mese',
      'Crea per me un piano dei pasti',
      'Crea para mí un plan de comidas',
      'Crée pour moi un plan de repas',
      'Maak voor mij een maaltijdplan',
      'Cria para mim um plano de refeições',
      'Sudaryk man valgiaraštį',
      'Gör en matsedel för mig',
      'Lav en madplan til mig',
      'Tee minulle ruokalista',
    ];
    for (const message of plain) {
      expect({ message, personal: personalFor(message) }).toEqual({
        message,
        personal: false,
      });
    }
  });

  it('keeps reading the plain requests that were already right', () => {
    expect(personalFor('Could you make me meal plan for monday?')).toBe(false);
    expect(personalFor('meal plan for the week')).toBe(false);
    expect(personalFor('зроби мені план харчування')).toBe(false);
  });

  it('does not read a personal marker out of the middle of another phrase', () => {
    // "for men" is a plan for a group, "from scratch" is home cooking rather
    // than model-written, and "individual portions" is how a dish is served.
    expect(personalFor('meal plan for men')).toBe(false);
    expect(personalFor('meal plan with recipes made from scratch')).toBe(false);
    expect(personalFor('meal plan with individual portions')).toBe(false);
    expect(personalFor('weekly meal plan for just me and my partner')).toBe(false);
  });
});

describe('an explicit personal request is written for the user', () => {
  it('honours the two explicit forms', () => {
    expect(personalFor('зроби план харчування особисто для мене')).toBe(true);
    expect(personalFor('make me a personal meal plan from my products')).toBe(true);
  });

  it('honours an explicit personal request in every language', () => {
    const explicit = [
      'make me a personal meal plan from my products',
      'meal plan especially for me',
      'зроби план харчування особисто для мене',
      'план харчування з моїх продуктів',
      'составь план питания специально для меня',
      'zrób jadłospis specjalnie dla mnie',
      'erstelle einen Wochenplan speziell für mich',
      'fă un plan de mese special pentru mine',
      'crea un piano dei pasti appositamente per me',
      'crea un plan de comidas especialmente para mí',
      'crée un plan de repas spécialement pour moi',
      'maak een maaltijdplan speciaal voor mij',
      'cria um plano de refeições especialmente para mim',
      'sudaryk valgiaraštį specialiai man',
      'gör en matsedel speciellt för mig',
      'lav en madplan specielt til mig',
      'tee ruokalista erityisesti minulle',
    ];
    for (const message of explicit) {
      expect({ message, personal: personalFor(message) }).toEqual({
        message,
        personal: true,
      });
    }
  });

  it('honours a plan asked for from the user\'s own food', () => {
    expect(personalFor('meal plan based on my fridge')).toBe(true);
    expect(personalFor('план харчування з мого холодильника')).toBe(true);
    expect(personalFor('plan de comidas con mis productos')).toBe(true);
  });

  it('honours a plan asked for around the user\'s own diet or goals', () => {
    expect(personalFor('weekly meal plan for my goals')).toBe(true);
    expect(personalFor('план харчування під мої цілі')).toBe(true);
  });

  it('honours the word personal in its own right', () => {
    expect(personalFor('personal meal plan')).toBe(true);
    expect(personalFor('personalized meal plan for the week')).toBe(true);
    expect(personalFor('персональний план харчування')).toBe(true);
    expect(personalFor('spersonalizowany jadłospis')).toBe(true);
  });
});

describe('a personal marker alone does not make a message a plan request', () => {
  /**
   * Records a gap rather than blessing it.
   *
   * A message reaches the planner by naming a meal plan outright, or by pairing
   * a cooking word with a span. "Personal plan" and "план" do neither, so these
   * never see the personal flag at all — they fall through to the ordinary
   * recipe answer. Someone who writes one of these and means a meal plan does
   * not get one; widening the gate to admit them would also admit "personal
   * shopping plan", so it is a decision on its own rather than part of
   * tightening the markers.
   */
  it('does not read a bare "plan" plus a personal marker as a meal plan', () => {
    expect(detectWeekPlanRequest('make me a personal plan from my products', WEDNESDAY)).toBeNull();
    expect(detectWeekPlanRequest('зроби план особисто для мене', WEDNESDAY)).toBeNull();
  });

  it('reads the same requests once they name a meal plan', () => {
    expect(personalFor('make me a personal meal plan from my products')).toBe(true);
    expect(personalFor('зроби план харчування особисто для мене')).toBe(true);
  });
});
