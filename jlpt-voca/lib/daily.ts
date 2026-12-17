import { offset, scheduleRecall, type DailyCard } from './spacing.ts';
export { localDay, MASTERY_STEP, type DailyCard } from './spacing.ts';
import type { AnswerMode } from './japanese.ts';
import type { Grade, Progress } from './progress.ts';
import { questionHint, type Word } from './vocabulary.ts';

export const DAILY_NEW_LIMIT = 10;
export const DAILY_REVIEW_LIMIT = 10;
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
export type DailyResult = { day: string; fresh: number; reviewed: number; correct: number; cardReviews?: number };
export type DailyProgress = Progress & {
  batchCatalogVersion?: 2;
  daily?: {
    cards: Record<string, DailyCard>;
    session: DailySession | null;
    history: DailyResult[];
  };
};

export function dueReviews(progress: DailyProgress, words: Word[], day: string, canReview?: (id: string) => boolean): string[] {
  const cards = progress.daily?.cards ?? {};
  return words
    .filter(word => {
      const card = cards[word.id];
      // A scheduled but ambiguous quiz returns as a self-rated flashcard.
      if (card) return card.due <= day;
      return progress.learned[word.id] && (canReview ? canReview(word.id) : questionHint(word, words).eligible);
    })
    .sort((a, b) => {
      // Existing non-daily words have no due date; scheduled cards go first.
      const da = cards[a.id]?.due ?? day;
      const db = cards[b.id]?.due ?? day;
      return da.localeCompare(db) ||
        Number(Boolean(cards[b.id]?.marked || progress.difficult[b.id])) -
        Number(Boolean(cards[a.id]?.marked || progress.difficult[a.id])) ||
        Number(Boolean(cards[b.id])) - Number(Boolean(cards[a.id]));
    })
    .map(word => word.id);
}

/** Input words must already be sorted by the selected level's source order. */
export function dailyPlan(progress: DailyProgress, words: Word[], day: string, canReview?: (id: string) => boolean): DailySession {
  const ongoing = progress.daily?.session;
  if (ongoing && (!ongoing.finished || ongoing.day >= day)) return ongoing;

  const cards = progress.daily?.cards ?? {};
  const newIds = words
    .filter(word => !cards[word.id] && !progress.learned[word.id])
    .slice(0, DAILY_NEW_LIMIT).map(word => word.id);
  const reviewIds = dueReviews(progress, words, day, canReview).slice(0, DAILY_REVIEW_LIMIT);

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

// Each optional extra round contains only still-due words, never another
// automatic pass over today's misses or a second set of new cards.
export function beginExtraReview(progress: DailyProgress, words: Word[], day: string, canReview?: (id: string) => boolean): DailyProgress {
  const daily = progress.daily;
  if (!daily?.session?.finished || daily.session.day !== day) return progress;
  const reviewIds = dueReviews(progress, words, day, canReview).slice(0, DAILY_REVIEW_LIMIT);
  if (!reviewIds.length) return progress;
  const session = { day, newIds: [], newIndex: 0, reviewIds, reviewIndex: 0, answers: [], finished: false };
  return { ...progress, daily: { ...daily, session } };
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
      session: { ...session, day, finished: true },
      history: [...daily.history, {
        day,
        fresh: session.newIds.length,
        reviewed: session.answers.length,
        correct: session.answers.filter(a => a.correct).length,
        ...(session.reviewIndex > session.answers.length ? { cardReviews: session.reviewIndex - session.answers.length } : {}),
      }].slice(-400),
    },
  };
}

export function advanceDailyNew(progress: DailyProgress, day: string, mark = false): DailyProgress {
  const daily = progress.daily;
  const session = daily?.session;
  const id = session?.newIds[session.newIndex];
  if (!daily || !session || session.finished || !id) return progress;
  const next = scheduleRecall(progress, id, day, !mark);
  return finalize({ ...next, daily: { ...next.daily!, session: { ...session, newIndex: session.newIndex + 1 } } }, day);
}

export function advanceReviewCard(progress: DailyProgress, day: string, remembered: boolean): DailyProgress {
  const session = progress.daily?.session;
  const id = session?.reviewIds[session.reviewIndex];
  if (!session || session.finished || session.newIndex < session.newIds.length || !id || progress.daily!.cards[id]?.due > day) return progress;
  const next = scheduleRecall(progress, id, day, remembered, true);
  return finalize({ ...next, daily: { ...next.daily!, session: { ...session, reviewIndex: session.reviewIndex + 1 } } }, day);
}

// A paused daily lesson may have reserved a card just rated in the library.
// Keep completed entries, typed scores and cursors intact; remove only that
// pending copy, or the learner would meet it twice (and could not grade it).
export function scheduleBatchRecall(progress: DailyProgress, id: string, day: string, remembered: boolean, review: boolean): DailyProgress {
  const next = scheduleRecall(progress, id, day, remembered, review);
  const session = next.daily!.session;
  if (!session || session.finished) return next;
  const newIds = session.newIds.filter((item, i) => i < session.newIndex || item !== id);
  const reviewIds = session.reviewIds.filter((item, i) => i < session.reviewIndex || item !== id);
  if (newIds.length === session.newIds.length && reviewIds.length === session.reviewIds.length) return next;
  if (!newIds.length && !reviewIds.length) return { ...next, daily: { ...next.daily!, session: null } };
  return finalize({ ...next, daily: { ...next.daily!, session: { ...session, newIds, reviewIds } } }, day);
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
  const next = scheduleRecall(progress, id, day, grade.correct, true);
  return finalize({
    ...next,
    daily: {
      ...next.daily!,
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
