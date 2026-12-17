import { localDay, recordBatchFirstPass, scheduleBatchRecall, type DailyProgress } from './daily.ts';

export type Grade = { correct: boolean; answer: string };
type Attempt = Grade & { id: string; input: string; round: number };

export type TestResult = {
  day: string;
  correct: number;
  total: number;
  // Optional so older results and batch tests remain valid.
  missedIds?: string[];
  recovered?: number;
};

export const PRACTICE_GROUP = 5;

export type Quiz = {
  kind?: 'practice' | 'batch';
  guided?: 'preview' | 'recall';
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

/** A guided test owns its retry queue. It never changes the daily schedule. */
function gradePractice(progress: DailyProgress, quiz: Quiz, day: string, attempts: Attempt[]): DailyProgress {
  const attempt = attempts[attempts.length - 1];
  const index = quiz.index + 1;
  const wrong = !quiz.round && !attempt.correct ? [...quiz.wrong, attempt.id] : quiz.wrong;
  const nextQuiz = { ...quiz, index, attempts, wrong };
  if (quiz.guided) {
    if (quiz.round) {
      if (index < wrong.length) return { ...progress, quiz: nextQuiz };
    } else {
      if (index < quiz.ids.length && index % PRACTICE_GROUP) return { ...progress, quiz: nextQuiz };
      // Exactly one retry of this group's misses before previewing any new words.
      if (wrong.length) return { ...progress, quiz: { ...nextQuiz, index: 0, round: 1 } };
    }
    const completed = attempts.filter(item => !item.round).length;
    if (completed < quiz.ids.length) return {
      ...progress, quiz: { ...nextQuiz, guided: 'preview', index: completed, wrong: [], round: 0 },
    };
  } else if (index < activeQuizIds(quiz).length) {
    return { ...progress, quiz: nextQuiz };
  }

  const firstPass = attempts.filter(item => !item.round);
  const latest = new Map(attempts.map(item => [item.id, item.correct]));
  const missedIds = quiz.ids.filter(id => latest.get(id) === false);
  const correct = firstPass.filter(item => item.correct).length;
  const result: TestResult = { day, correct, total: quiz.ids.length, missedIds,
    ...(quiz.guided ? { recovered: attempts.filter(item => item.round && item.correct).length } : {}) };
  return { ...progress, quiz: null, tests: [...(progress.tests ?? []), result].slice(-50) };
}

export function applyGrade(progress: DailyProgress, input: string, grade: Grade, day = localDay()): DailyProgress {
  const quiz = progress.quiz;
  if (!quiz || quiz.guided === 'preview') return progress;
  const ids = activeQuizIds(quiz);
  const id = ids[quiz.index];
  if (!id) return progress;
  const attempts = [...(quiz.attempts ?? []), { id, input, round: quiz.round, ...grade }];
  if (quiz.kind === 'practice') return gradePractice(progress, quiz, day, attempts);
  const hasSchedule = Boolean(progress.daily?.cards[id]);
  const next = scheduleBatchRecall(progress, id, day, grade.correct, hasSchedule,
    hasSchedule || Boolean(progress.difficult[id]) || !grade.correct);
  const index = quiz.index + 1;
  next.quiz = index >= ids.length ? null : {
    ...quiz, index, attempts,
    wrong: !grade.correct && quiz.round === 0 ? [...quiz.wrong, id] : quiz.wrong,
  };
  if (!next.quiz && quiz.kind) next.tests = [...(progress.tests ?? []), {
    day, correct: attempts.filter(attempt => attempt.correct).length, total: ids.length,
  }].slice(-50);
  return next;
}
