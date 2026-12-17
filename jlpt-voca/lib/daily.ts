import type { AnswerMode } from './japanese.ts';
import type { Grade, Progress } from './progress.ts';
import { questionHint, type Word } from './vocabulary.ts';

export const DAILY_NEW_LIMIT = 10;
export const DAILY_REVIEW_LIMIT = 10;
export const MASTERY_STEP = 3;
export type DailyCard = { step: number; due: string; marked: boolean };
export type DailyAnswer = Grade & { id: string; input: string; mode?: AnswerMode };
export type DailySession = {
  day: string;
  newIds: string[];
  reviewIds: string[];
  newIndex: number;
  reviewIndex: number;
  answers: DailyAnswer[];
  finished: boolean;
};
export type DailyResult = { day: string; fresh: number; reviewed: number; correct: number };
export type DailyProgress = Progress & {
  batchCatalogVersion?: 2;
  daily?: {
    cards: Record<string, DailyCard>;
    session: DailySession | null;
    history: DailyResult[];
  };
};

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function offset(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Input words must already be sorted by the selected level's source order. */
export function dailyPlan(progress: DailyProgress, words: Word[], day: string, canReview?: (id: string) => boolean): DailySession {
  const ongoing = progress.daily?.session;
  if (ongoing && (!ongoing.finished || ongoing.day >= day)) return ongoing;

  const cards = progress.daily?.cards ?? {};
  const newIds = words
    .filter(word => !cards[word.id] && !progress.learned[word.id])
    .slice(0, DAILY_NEW_LIMIT).map(word => word.id);
  const reviewIds = words
    .filter(word => {
      const card = cards[word.id];
      return card ? card.due <= day : Boolean(progress.learned[word.id]);
    })
    .filter(word => canReview ? canReview(word.id) : questionHint(word, words).eligible)
    .sort((a, b) => {
      // Existing non-daily words have no due date; scheduled cards go first.
      const da = cards[a.id]?.due ?? day;
      const db = cards[b.id]?.due ?? day;
      return da.localeCompare(db) ||
        Number(Boolean(cards[b.id]?.marked || progress.difficult[b.id])) -
        Number(Boolean(cards[a.id]?.marked || progress.difficult[a.id])) ||
        Number(Boolean(cards[b.id])) - Number(Boolean(cards[a.id]));
    })
    .slice(0, DAILY_REVIEW_LIMIT).map(word => word.id);

  return {
    day, newIds, reviewIds, newIndex: 0, reviewIndex: 0, answers: [],
    finished: newIds.length + reviewIds.length === 0,
  };
}

export function beginDaily(progress: DailyProgress, words: Word[], day: string, canReview?: (id: string) => boolean): DailyProgress {
  const state = progress.daily;
  const session = dailyPlan(progress, words, day, canReview);
  if (session === state?.session || session.finished) return progress;
  return { ...progress, daily: { cards: state?.cards ?? {}, history: state?.history ?? [], session } };
}

function finalize(progress: DailyProgress, day: string): DailyProgress {
  const daily = progress.daily!;
  const session = daily.session!;
  if (session.newIndex < session.newIds.length || session.reviewIndex < session.reviewIds.length) {
    return progress;
  }
  return {
    ...progress,
    daily: {
      ...daily,
      session: { ...session, finished: true },
      history: [...daily.history, {
        day,
        fresh: session.newIds.length,
        reviewed: session.answers.length,
        correct: session.answers.filter(a => a.correct).length,
      }].slice(-400),
    },
  };
}

export function advanceDailyNew(progress: DailyProgress, day: string, mark = false): DailyProgress {
  const daily = progress.daily;
  const session = daily?.session;
  const id = session?.newIds[session.newIndex];
  if (!daily || !session || session.finished || !id) return progress;
  return finalize({
    ...progress,
    daily: {
      ...daily,
      cards: { ...daily.cards, [id]: { step: 0, due: offset(day, 1), marked: mark } },
      session: { ...session, newIndex: session.newIndex + 1 },
    },
  }, day);
}

export function gradeDaily(progress: DailyProgress, input: string, grade: Grade, day: string, mode?: AnswerMode): DailyProgress {
  const daily = progress.daily;
  const session = daily?.session;
  const id = session?.reviewIds[session.reviewIndex];
  if (!daily || !session || session.finished || !id || session.newIndex < session.newIds.length) {
    return progress;
  }
  const card = daily.cards[id];
  // Rollback of a device clock or an early action does not count toward mastery.
  if (card && card.due > day) return progress;
  const step = grade.correct ? Math.min(MASTERY_STEP, (card?.step ?? 0) + 1) : 0;
  const interval = [1, 3, 7, 14][step];
  return finalize({
    ...progress,
    daily: {
      ...daily,
      cards: { ...daily.cards, [id]: { step, due: offset(day, interval), marked: !grade.correct } },
      session: {
        ...session,
        reviewIndex: session.reviewIndex + 1,
        answers: [...session.answers, { id, input, ...grade, ...(mode ? { mode } : {}) }],
      },
    },
  }, day);
}

export function dailyStreak(progress: DailyProgress, day: string): number {
  const completed = new Set((progress.daily?.history ?? []).map(entry => entry.day));
  let start = completed.has(day) ? day : offset(day, -1);
  let count = 0;
  while (completed.has(start)) {
    count++;
    start = offset(start, -1);
  }
  return count;
}
