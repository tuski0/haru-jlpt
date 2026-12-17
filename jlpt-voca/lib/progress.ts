import { localDay, recordBatchFirstPass, scheduleBatchRecall, type DailyProgress } from './daily.ts';

export type Grade = { correct: boolean; answer: string };
type Attempt = Grade & { id: string; input: string; round: number };

export type TestResult = { day: string; correct: number; total: number };

export type Quiz = {
  kind?: 'practice' | 'batch';
  ids: string[];
  index: number;
  wrong: string[];
  round: number;
  attempts: Attempt[];
};

export type Progress = {
  learned: Record<string, boolean>;
  difficult: Record<string, boolean>;
  batch: number;
  position: number;
  phase: 'learn' | 'review' | 'home';
  review: string[];
  reviewIndex: number;
  pending: number[];
  quiz: Quiz | null;
  tests?: TestResult[];
};

export function emptyProgress(): Progress {
  return {
    learned: {},
    difficult: {},
    batch: 0,
    position: 0,
    phase: 'home',
    review: [],
    reviewIndex: 0,
    pending: [],
    quiz: null,
  };
}

export function classifyWord(progress: DailyProgress, ids: string[], known: boolean, day = localDay()): DailyProgress {
  const oldReview = progress.phase === 'review';
  const id = oldReview ? progress.review[progress.reviewIndex] : ids[progress.position];
  if (!id || progress.phase === 'home') return progress;
  const next = oldReview
    ? scheduleBatchRecall(progress, id, day, known, true)
    : recordBatchFirstPass(progress, id, day, known);
  // Existing saved reviews can finish, but a new batch never starts a
  // second pass immediately after rating the last card.
  if (oldReview) {
    next.reviewIndex++;
    if (next.reviewIndex >= next.review.length) next.phase = 'home';
  } else if (next.position + 1 === ids.length) {
    next.review = [];
    next.reviewIndex = 0;
    if (ids.some(item => next.difficult[item] && !next.daily?.cards[item])) next.pending = [...next.pending, next.batch];
    next.batch++;
    next.position = 0;
    next.phase = 'home';
  } else {
    next.position++;
  }
  return next;
}

export function activeQuizIds(quiz: Quiz): string[] {
  return quiz.round === 0 || !quiz.wrong.length ? quiz.ids : quiz.wrong;
}

export function applyGrade(progress: DailyProgress, input: string, grade: Grade, day = localDay()): DailyProgress {
  const quiz = progress.quiz;
  if (!quiz) return progress;
  const ids = activeQuizIds(quiz);
  const id = ids[quiz.index];
  if (!id) return progress;
  const hasSchedule = Boolean(progress.daily?.cards[id]);
  const next = quiz.kind === 'practice' ? { ...progress } : scheduleBatchRecall(progress, id, day, grade.correct, hasSchedule,
    hasSchedule || Boolean(progress.difficult[id]) || !grade.correct);
  const index = quiz.index + 1;
  const attempts = [...(quiz.attempts ?? []), { id, input, round: quiz.round, ...grade }];
  next.quiz = index >= ids.length ? null : {
    ...quiz, index, attempts,
    wrong: !grade.correct && quiz.round === 0 ? [...quiz.wrong, id] : quiz.wrong,
  };
  if (!next.quiz && quiz.kind) next.tests = [...(progress.tests ?? []), {
    day, correct: attempts.filter(attempt => attempt.correct).length, total: ids.length,
  }].slice(-50);
  return next;
}
