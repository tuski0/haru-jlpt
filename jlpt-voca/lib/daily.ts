import { UNIT_SIZE } from './study-size.ts';
import type { UnitBook } from './word-units.ts';
import { offset, recordFirstPass, scheduleRecall, type DailyCard } from './spacing.ts';
export { localDay, MASTERY_STEP, type DailyCard } from './spacing.ts';
import type { AnswerMode } from './japanese.ts';
import type { Grade, Progress } from './progress.ts';
import type { Course, CourseRun, SavedExplanation } from './study-cycle.ts';
import type { Word } from './vocabulary.ts';

export const DAILY_NEW_LIMIT = UNIT_SIZE;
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
  extra?: true;
  explanation?: DailyAnswer;
};
export type DailyResult = { day: string; fresh: number; reviewed: number; correct: number; cardReviews?: number; unitCards?: number; typed?: number };
export type DailyProgress = Progress & {
  batchCatalogVersion?: 2;
  units?: UnitBook;
  courses?: Partial<Record<Course, CourseRun>>;
  quizExplanation?: SavedExplanation;
  daily?: {
    cards: Record<string, DailyCard>;
    session: DailySession | null;
    history: DailyResult[];
    testLesson?: { day: string; ids: string[] };
  };
};

export function dueReviews(progress: DailyProgress, words: Word[], day: string): string[] {
  const cards = progress.daily?.cards ?? {};
  return words
    .filter(word => {
      const card = cards[word.id];
      // A scheduled but ambiguous quiz returns as a self-rated flashcard.
      if (card) return card.due <= day;
      return progress.difficult[word.id];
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
export function dailyPlan(progress: DailyProgress, words: Word[], day: string): DailySession {
  const ongoing = progress.daily?.session;
  if (ongoing && (!ongoing.finished || ongoing.day >= day)) return ongoing;

  const cards = progress.daily?.cards ?? {};
  const newIds = words
    .filter(word => !cards[word.id] && !progress.learned[word.id])
    .slice(0, DAILY_NEW_LIMIT).map(word => word.id);
  const reviewIds = dueReviews(progress, words, day).slice(0, DAILY_REVIEW_LIMIT);

  return {
    day, newIds, reviewIds, newIndex: 0, reviewIndex: 0, answers: [],
    finished: newIds.length + reviewIds.length === 0,
  };
}

export function beginDaily(progress: DailyProgress, words: Word[], day: string): DailyProgress {
  const state = progress.daily;
  const session = dailyPlan(progress, words, day);
  if (session === state?.session || session.finished) return progress;
  return { ...progress, daily: { ...state, cards: state?.cards ?? {}, history: state?.history ?? [], session } };
}

// Each optional extra round contains only still-due words, never another
// automatic pass over today's misses or a second set of new cards.
export function beginExtraReview(progress: DailyProgress, words: Word[], day: string): DailyProgress {
  const daily = progress.daily;
  if (!daily?.session?.finished || daily.session.day !== day) return progress;
  const reviewIds = dueReviews(progress, words, day).slice(0, DAILY_REVIEW_LIMIT);
  if (!reviewIds.length) return progress;
  const session = { day, newIds: [], newIndex: 0, reviewIds, reviewIndex: 0, answers: [], finished: false, extra: true as const };
  return { ...progress, daily: { ...daily, session } };
}

// Store only observed activity, in the same transaction as the answer. Opening
// or resuming a lesson is not a study event; never infer dates for old saves.
export function logStudy(progress: DailyProgress, day: string, kind: 'fresh' | 'reviewed' | 'cardReviews' | 'unitCards' | 'typed', correct = false): DailyProgress {
  const daily = progress.daily ?? { cards: {}, session: null, history: [] };
  const history = [...daily.history];
  const index = history.findLastIndex(row => row.day === day);
  const row = index >= 0 ? history[index] : { day, fresh: 0, reviewed: 0, correct: 0 };
  const updated = { ...row, [kind]: (row[kind] ?? 0) + 1, correct: row.correct + Number(kind === 'reviewed' && correct) };
  if (index < 0) history.push(updated); else history[index] = updated;
  return { ...progress, daily: { ...daily, history: history.sort((a,b) => a.day.localeCompare(b.day)).slice(-400) } };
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
      ...(!session.extra ? { testLesson: { day, ids: [...new Set([...session.newIds, ...session.reviewIds])] } } : {}),
    },
  };
}

export function advanceDailyNew(progress: DailyProgress, day: string, mark = false): DailyProgress {
  const daily = progress.daily;
  const session = daily?.session;
  const id = session?.newIds[session.newIndex];
  if (!daily || !session || session.finished || !id) return progress;
  const next = recordFirstPass(progress, id, !mark);
  const reviewIds = mark && !daily.cards[id] && !session.reviewIds.includes(id)
    ? [...session.reviewIds, id] : session.reviewIds;
  return logStudy(finalize({ ...next, daily: { ...daily, session: { ...session, reviewIds, newIndex: session.newIndex + 1 } } }, day), day, 'fresh');
}

export function advanceReviewCard(progress: DailyProgress, day: string, remembered: boolean): DailyProgress {
  const session = progress.daily?.session;
  const id = session?.reviewIds[session.reviewIndex];
  if (!session || session.finished || session.newIndex < session.newIds.length || !id || (progress.daily!.cards[id]?.due ?? day) > day) return progress;
  const next = scheduleRecall(progress, id, day, remembered, Boolean(progress.daily!.cards[id]));
  return logStudy(finalize({ ...next, daily: { ...next.daily!, session: { ...session, reviewIndex: session.reviewIndex + 1 } } }, day), day, 'cardReviews');
}

// A paused daily lesson may have reserved a card just rated in the library.
// Keep completed entries, typed scores and cursors intact; remove only that
// pending copy, or the learner would meet it twice (and could not grade it).
export function scheduleBatchRecall(progress: DailyProgress, id: string, day: string, remembered: boolean, review: boolean, shouldSchedule = review || !remembered): DailyProgress {
  const next = shouldSchedule
    ? scheduleRecall(recordFirstPass(progress, id, remembered), id, day, remembered, review)
    : recordFirstPass(progress, id, remembered);
  return removePendingFromDaily(next, id, day, true);
}

export function recordBatchFirstPass(progress: DailyProgress, id: string, day: string, known: boolean): DailyProgress {
  return removePendingFromDaily(recordFirstPass(progress, id, known), id, day, false);
}

function removePendingFromDaily(next: DailyProgress, id: string, day: string, removeReview: boolean): DailyProgress {
  const daily = next.daily;
  const session = daily?.session;
  if (!session || session.finished) return next;
  const newIds = session.newIds.filter((item, i) => i < session.newIndex || item !== id);
  const reviewIds = removeReview ? session.reviewIds.filter((item, i) => i < session.reviewIndex || item !== id) : session.reviewIds;
  if (newIds.length === session.newIds.length && reviewIds.length === session.reviewIds.length) return next;
  if (!newIds.length && !reviewIds.length) return { ...next, daily: { ...daily!, session: null } };
  return finalize({ ...next, daily: { ...daily!, session: { ...session, newIds, reviewIds } } }, day);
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
  const next = scheduleRecall(progress, id, day, grade.correct, Boolean(card));
  return logStudy(finalize({
    ...next,
    daily: {
      ...next.daily!,
      session: {
        ...session,
        reviewIndex: session.reviewIndex + 1,
        answers: [...session.answers, { id, input, ...grade, ...(mode ? { mode } : {}) }],
      },
    },
  }, day), day, 'reviewed', grade.correct);
}

export function completedStudyDays(progress: DailyProgress): string[] {
  const history = progress.daily?.history ?? [];
  return history.filter(entry => entry.fresh > 0 || entry.reviewed > 0 || (entry.cardReviews ?? 0) > 0 || (entry.unitCards ?? 0) > 0 || (entry.typed ?? 0) > 0).map(entry => entry.day);
}

export function streakFromDays(days: Iterable<string>, day: string): number {
  const completed = new Set(days);
  let start = completed.has(day) ? day : offset(day, -1);
  let count = 0;
  while (completed.has(start)) {
    count++;
    start = offset(start, -1);
  }
  return count;
}

export function dailyStreak(progress: DailyProgress, day: string): number {
  return streakFromDays(completedStudyDays(progress), day);
}

/** Test from the completed lesson, not a newly generated plan or today's entire deck. */
export function completedLessonTest(progress: DailyProgress, day: string, eligible: (id: string) => boolean) {
  const daily = progress.daily;
  const session = daily?.session;
  const snapshot = daily?.testLesson;
  const ids = snapshot?.day === day ? snapshot.ids
    : session?.day === day && session.finished && !session.extra ? [...session.newIds, ...session.reviewIds] : [];
  const unique = [...new Set(ids)];
  const testIds = unique.filter(eligible);
  return { ids: testIds, excluded: unique.length - testIds.length };
}
