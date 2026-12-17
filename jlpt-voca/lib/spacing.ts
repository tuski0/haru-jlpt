import type { DailyProgress } from './daily.ts';

export const MASTERY_STEP = 3;
// Older saves only have step, due and marked. Step counts spaced successes,
// not the initial self-rating or an early, user-initiated practice attempt.
export type DailyCard = { step: number; due: string; marked: boolean; interval?: 3 | 7 | 14 };

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function offset(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nextRecall(card: DailyCard | undefined, day: string, remembered: boolean, review = false): DailyCard {
  if (!remembered) return { step: 0, due: offset(day, 1), marked: true };
  const early = card && card.due > day;
  const previous = card?.interval ?? [1, 3, 7, 14][card?.step ?? 0];
  if (early && !card.marked && previous >= 3) {
    // Never multiply the interval by repeatedly taking the optional test.
    const minimum = offset(day, 3);
    return card.due >= minimum ? card : { ...card, due: minimum };
  }
  const earned = card?.step ?? 0;
  const step = review && !early ? Math.min(MASTERY_STEP, earned + 1) : earned;
  const interval = previous >= 7 ? 14 : previous >= 3 ? 7 : 3;
  return { step, due: offset(day, interval), marked: false, interval };
}

// A first pass records familiarity, not a review date. Keep established
// schedules if a word is encountered again in a different study mode.
export function recordFirstPass(progress: DailyProgress, id: string, known: boolean): DailyProgress {
  const difficult = { ...progress.difficult };
  if (!progress.daily?.cards[id]) {
    if (known) delete difficult[id];
    else difficult[id] = true;
  }
  return { ...progress, difficult, learned: { ...progress.learned, [id]: true } };
}

export function scheduleRecall(progress: DailyProgress, id: string, day: string, remembered: boolean, review = false): DailyProgress {
  const daily = progress.daily ?? { cards: {}, session: null, history: [] };
  const card = nextRecall(daily.cards[id], day, remembered, review);
  const difficult = { ...progress.difficult };
  if (card.marked) difficult[id] = true;
  else delete difficult[id];
  return { ...progress, difficult, daily: { ...daily, cards: { ...daily.cards, [id]: card } } };
}
