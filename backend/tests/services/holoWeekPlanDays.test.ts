/**
 * Tests for the days a meal-plan request resolves to.
 *
 * A plan asked for a named day must cover that day and no other: the card is
 * built straight from this list, so a message naming Monday that comes back
 * with seven days is a week the user did not ask for. Counted spans and the
 * no-day default are covered alongside, because the named-day path must not
 * change either of them.
 */

import { detectWeekPlanRequest } from '../../src/services/holoWeekPlanService';

/** A fixed Wednesday, so counted spans have a known starting point. */
const WEDNESDAY = new Date(2026, 7, 19, 12, 0, 0);

function daysFor(message: string): string[] | null {
  const request = detectWeekPlanRequest(message, WEDNESDAY);
  return request ? request.days : null;
}

const ALL_WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

describe('detectWeekPlanRequest — named single day', () => {
  it('plans only Monday for "Give me meal plan for Monday"', () => {
    expect(daysFor('Give me meal plan for Monday')).toEqual(['mon']);
  });

  it('reads a lowercase weekday the same way', () => {
    expect(daysFor('give me meal plan for monday')).toEqual(['mon']);
  });

  it('reads a weekday abbreviation', () => {
    expect(daysFor('Meal plan for Fri')).toEqual(['fri']);
  });

  it('plans only Friday for "on Friday"', () => {
    expect(daysFor('Give me a meal plan on Friday')).toEqual(['fri']);
  });

  it('reads the inflected Russian weekday', () => {
    expect(daysFor('Дай план питания на понедельник')).toEqual(['mon']);
  });

  it('reads the inflected Ukrainian weekday', () => {
    expect(daysFor('Дай план харчування на понеділок')).toEqual(['mon']);
  });

  it('reads a weekday in each remaining app language', () => {
    const cases: Array<[string, string[]]> = [
      ['Sudaryk valgiaraštį penktadieniui', ['fri']],
      ['Jadłospis na środę', ['wed']],
      ['Speiseplan für Donnerstag', ['thu']],
      ['Plan de mese pentru marți', ['tue']],
      ['Piano dei pasti per giovedì', ['thu']],
      ['Plan de repas pour mercredi', ['wed']],
      ['Plan de comidas para el miércoles', ['wed']],
      ['Maaltijdplan voor donderdag', ['thu']],
      ['Matsedel för torsdag', ['thu']],
      ['Madplan til torsdag', ['thu']],
      ['Ruokalista torstaille', ['thu']],
      ['Plano de refeições para quinta', ['thu']],
    ];
    for (const [message, expected] of cases) {
      expect(daysFor(message)).toEqual(expected);
    }
  });
});

describe('detectWeekPlanRequest — named lists and ranges', () => {
  it('plans exactly the two days named, in week order', () => {
    expect(daysFor('Meal plan for Monday and Tuesday')).toEqual(['mon', 'tue']);
  });

  it('keeps week order when the days are named out of order', () => {
    expect(daysFor('Meal plan for Friday and Tuesday')).toEqual(['tue', 'fri']);
  });

  it('expands a dashed range', () => {
    expect(daysFor('Meal plan Mon-Wed')).toEqual(['mon', 'tue', 'wed']);
  });

  it('expands an en-dashed range', () => {
    expect(daysFor('Meal plan Mon–Wed')).toEqual(['mon', 'tue', 'wed']);
  });

  it('expands a spelled range', () => {
    expect(daysFor('Meal plan from Thursday to Saturday')).toEqual(['thu', 'fri', 'sat']);
  });

  it('expands a Russian spelled range', () => {
    expect(daysFor('План питания с понедельника по среду')).toEqual(['mon', 'tue', 'wed']);
  });

  it('wraps a range that crosses the end of the week', () => {
    expect(daysFor('Meal plan Saturday to Monday')).toEqual(['mon', 'sat', 'sun']);
  });

  it('plans three named days as a list, not a span', () => {
    expect(daysFor('Meal plan for Monday, Wednesday and Friday')).toEqual(['mon', 'wed', 'fri']);
  });

  it('plans the weekend as Saturday and Sunday', () => {
    expect(daysFor('Give me a meal plan for the weekend')).toEqual(['sat', 'sun']);
  });

  it('plans the weekend in Russian and Ukrainian', () => {
    expect(daysFor('План питания на выходные')).toEqual(['sat', 'sun']);
    expect(daysFor('План харчування на вихідні')).toEqual(['sat', 'sun']);
  });
});

describe('detectWeekPlanRequest — days named relative to now', () => {
  it('plans only tomorrow for "meal plan for tomorrow"', () => {
    expect(daysFor('Make for me meal plan for tomorrow')).toEqual(['thu']);
  });

  it('plans only today for "meal plan for today"', () => {
    expect(daysFor('Make for me meal plan for today')).toEqual(['wed']);
  });

  it('wraps tomorrow past the end of the week', () => {
    const sunday = new Date(2026, 7, 23, 12, 0, 0);
    expect(detectWeekPlanRequest('Meal plan for tomorrow', sunday)?.days).toEqual(['mon']);
  });

  it('reads tomorrow in each app language', () => {
    const cases = [
      'План питания на завтра',
      'План харчування на завтра',
      'Jadłospis na jutro',
      'Speiseplan für morgen',
      'Plan de mese pentru mâine',
      'Piano dei pasti per domani',
      'Plan de comidas para mañana',
      'Plan de repas pour demain',
      'Maaltijdplan voor morgen',
      'Plano de refeições para amanhã',
      'Valgiaraštis rytoj',
      'Matsedel för imorgon',
      'Madplan til i morgen',
      'Ruokalista huomenna',
    ];
    for (const message of cases) {
      expect(daysFor(message)).toEqual(['thu']);
    }
  });

  it('reads today in each app language', () => {
    const cases = [
      'План питания на сегодня',
      'План харчування на сьогодні',
      'Jadłospis na dzisiaj',
      'Speiseplan für heute',
      'Plan de mese pentru azi',
      'Piano dei pasti per oggi',
      'Plan de comidas para hoy',
      "Plan de repas pour aujourd'hui",
      'Maaltijdplan voor vandaag',
      'Plano de refeições para hoje',
      'Valgiaraštis šiandien',
      'Matsedel för idag',
      'Madplan til i dag',
      'Ruokalista tänään',
    ];
    for (const message of cases) {
      expect(daysFor(message)).toEqual(['wed']);
    }
  });

  it('plans both when a weekday and tomorrow are named together', () => {
    expect(daysFor('Meal plan for tomorrow and Saturday')).toEqual(['thu', 'sat']);
  });

  it('does not read a relative day out of the start of another word', () => {
    expect(daysFor('Meal plan with azijn')).toEqual(ALL_WEEK);
    expect(daysFor('Meal plan with tomorrowland cake')).toEqual(ALL_WEEK);
  });

  it('does not read a Spanish or Portuguese breakfast as tomorrow', () => {
    expect(daysFor('Plan de comidas, solo desayuno por la mañana')).toEqual(ALL_WEEK);
    expect(daysFor('Plano de refeições com café da manhã')).toEqual(ALL_WEEK);
  });
});

describe('detectWeekPlanRequest — counted spans stay as they were', () => {
  it('plans two days forward from today for "for 2 days"', () => {
    expect(daysFor('Give me meal plan for 2 days')).toEqual(['wed', 'thu']);
  });

  it('plans one day for "for one day"', () => {
    expect(daysFor('Give me meal plan for one day')).toEqual(['wed']);
  });

  it('plans two days for a spelled count', () => {
    expect(daysFor('Give me meal plan for two days')).toEqual(['wed', 'thu']);
  });

  it('plans two days for a Russian count', () => {
    expect(daysFor('План питания на 2 дня')).toEqual(['wed', 'thu']);
  });

  it('wraps a count that runs past Sunday', () => {
    const saturday = new Date(2026, 7, 22, 12, 0, 0);
    expect(detectWeekPlanRequest('Meal plan for 3 days', saturday)?.days).toEqual([
      'sat', 'sun', 'mon',
    ]);
  });
});

describe('detectWeekPlanRequest — defaults and fallbacks', () => {
  it('plans the full week when no day is specified', () => {
    expect(daysFor('Give me a meal plan')).toEqual(ALL_WEEK);
  });

  it('plans the full week for an explicit week request', () => {
    expect(daysFor('Give me a meal plan for the week')).toEqual(ALL_WEEK);
  });

  it('falls back to the full week when the named day is not a weekday', () => {
    expect(daysFor('Give me a meal plan for Blursday')).toEqual(ALL_WEEK);
  });

  it('does not read a weekday out of the middle of another word', () => {
    expect(daysFor('Meal plan with sun-dried tomatoes')).toEqual(ALL_WEEK);
    expect(daysFor('План питания среди недели')).toEqual(ALL_WEEK);
  });

  it('still hands shopping-list requests back to the shopping path', () => {
    expect(detectWeekPlanRequest('Shopping list for Monday', WEDNESDAY)).toBeNull();
  });

  it('leaves the named slots alone', () => {
    const request = detectWeekPlanRequest('Meal plan for Monday, breakfast only', WEDNESDAY);
    expect(request?.days).toEqual(['mon']);
    expect(request?.slots).toEqual(['breakfast']);
  });

  it('leaves a named calorie target alone', () => {
    const request = detectWeekPlanRequest('Meal plan for Monday, 1800 kcal', WEDNESDAY);
    expect(request?.days).toEqual(['mon']);
    expect(request?.kcalPerDay).toBe(1800);
  });
});
