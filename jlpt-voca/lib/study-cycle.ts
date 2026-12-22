import { completedLessonTest, logStudy, type DailyProgress } from './daily.ts';
import { activeQuizIds, applyGrade, type Grade, type Quiz, type TestResult } from './progress.ts';
import type { AnswerMode } from './japanese.ts';

export type Course = 'daily' | 'batch';
export type Scope = Course | 'standalone';
export type SavedExplanation = { id: string; input: string; mode: AnswerMode; grade: Grade; index: number; count: number; round: number; guided: boolean };
export type CourseRun = {
  day: string; batch?: number; cards: number; reviewed: number;
  quiz: Quiz | null; result?: TestResult; explanation?: SavedExplanation;
};

export function questionSet(ids: string[], kind: 'batch' | 'practice'): Quiz {
  return { kind, ids, index: 0, wrong: [], round: 0, attempts: [] };
}

function withRun(progress: DailyProgress, course: Course, run: CourseRun): DailyProgress {
  return { ...progress, courses: { ...progress.courses, [course]: run } };
}

// Pair the final card/review write with creation of its exact test. Never replace
// a paused independent test, and don't silently restart an already finished run.
export function finishDailyLesson(before: DailyProgress, next: DailyProgress, canAsk: (id: string) => boolean): DailyProgress {
  const session = next.daily?.session;
  if (!session?.finished || session.extra || before.daily?.session?.finished || !before.daily?.session) return next;
  const { ids } = completedLessonTest(next, session.day, canAsk);
  return withRun(next, 'daily', {
    day: session.day, cards: session.newIds.length, reviewed: session.reviewIndex,
    quiz: ids.length ? questionSet(ids, 'practice') : null,
  });
}

export function finishWordbookLesson(before: DailyProgress, next: DailyProgress, ids: string[], day: string, canAsk: (id: string) => boolean): DailyProgress {
  if (before.phase === 'home' || next.phase !== 'home') return next;
  const misses = next.pending.includes(before.batch)
    ? [...new Set(ids)].filter(id => next.difficult[id] && !next.daily?.cards[id] && canAsk(id)) : [];
  return withRun({ ...next, pending: next.pending.filter(n => n !== before.batch || !misses.length) }, 'batch', {
    day, batch: before.batch, cards: before.phase === 'learn' ? ids.length : 0, reviewed: before.phase === 'review' ? before.review.length : 0,
    quiz: misses.length ? questionSet(misses, 'batch') : null,
  });
}

export function quizFor(progress: DailyProgress, scope: Scope): Quiz | null {
  return (scope === 'standalone' ? progress.quiz : progress.courses?.[scope]?.quiz) ?? null;
}

export function explanationFrom(progress: DailyProgress, scope: Scope) {
  return scope === 'standalone' ? progress.quizExplanation : progress.courses?.[scope]?.explanation;
}

export function acknowledgeExplanation(progress: DailyProgress, scope: Scope): DailyProgress {
  if (!explanationFrom(progress, scope)) return progress;
  if (scope === 'standalone') {
    const { quizExplanation: _, ...rest } = progress;
    return rest;
  }
  const { explanation: _, ...rest } = progress.courses![scope]!;
  return withRun(progress, scope, rest);
}

export function recordQuizAnswer(progress: DailyProgress, scope: Scope, input: string, mode: AnswerMode, grade: Grade, day: string) {
  const quiz = quizFor(progress, scope);
  if (!quiz || explanationFrom(progress, scope)) return progress;
  const ids = activeQuizIds(quiz);
  const id = ids[quiz.index];
  if (!id) return progress;
  const base = scope === 'standalone' ? progress : { ...progress, quiz };
  let next = applyGrade(base, input, grade, day);
  if (next === base) return progress;
  next = logStudy(next, day, 'typed');
  const advanced = next.quiz?.guided === 'preview' ? { ...next.quiz, guided: 'recall' as const } : next.quiz;
  if (!advanced && quiz.kind !== 'practice') {
    const attempts = [...(quiz.attempts ?? []), { id, input, ...grade, round: quiz.round }];
    const missedIds = [...new Set(attempts.filter(a => !a.correct).map(a => a.id))];
    // Old saved tests predate the kind tag. Don't show an unrelated previous
    // result just because that older grader didn't append a history entry.
    const prior = quiz.kind === 'batch' ? next.tests!.slice(0, -1) : (next.tests ?? []);
    next = { ...next, tests: [...prior, { day, total: ids.length, correct: attempts.filter(a => a.correct).length, missedIds }].slice(-50) };
  }
  // Incorrect answers stay readable when paused or refreshed, including the
  // very last one, even though their grading and scheduling already succeeded.
  const explanation = grade.correct ? undefined : {
    id, input, mode, grade, index: quiz.index, round: quiz.round, count: ids.length, guided: Boolean(quiz.guided),
  };
  if (scope === 'standalone') return { ...next, quiz: advanced, ...(explanation && { quizExplanation: explanation }) };
  const run = progress.courses![scope]!;
  return withRun({ ...next, quiz: progress.quiz }, scope, {
    ...run, quiz: advanced, ...(explanation && { explanation }),
    ...(!advanced && { result: next.tests?.at(-1) }),
  });
}

/** Older installations saved reading prompts alongside written prompts.
 * Keep all past answers, but never grade a removed prompt as a miss. Review
 * cards and schedules are untouched; only the pending typing queues change.
 */
export function keepWrittenQuestions(progress: DailyProgress, canAsk: (id: string) => boolean, day: string): DailyProgress {
  let next = progress;
  for (const scope of ['standalone', 'daily', 'batch'] as const) {
    const original = quizFor(next, scope);
    if (!original) continue;
    const attempts = original.attempts ?? [];
    const firstPass = attempts.filter(attempt => attempt.round === 0);
    const done = original.round ? firstPass.length : original.index;
    const ids = original.ids.filter((id, index) => index < done || canAsk(id));
    const wrong = original.wrong.filter((id, index) => (original.round > 0 && index < original.index) || canAsk(id));
    if (ids.length === original.ids.length && wrong.length === original.wrong.length) continue;

    let quiz: Quiz | null = { ...original, ids, wrong };
    if (original.round && original.index >= wrong.length) {
      quiz = original.guided && firstPass.length < ids.length
        ? { ...quiz, guided: 'recall', index: firstPass.length, round: 0, wrong: [] }
        : null;
    } else if (!original.round && original.index >= ids.length) {
      quiz = original.guided && wrong.length ? { ...quiz, guided: 'recall', index: 0, round: 1 } : null;
    }
    const run = scope === 'standalone' ? undefined : next.courses![scope]!;
    const result = !quiz && firstPass.length ? {
      day: run?.day ?? day, total: firstPass.length, correct: firstPass.filter(attempt => attempt.correct).length,
      missedIds: [...new Map(attempts.map(attempt => [attempt.id, attempt.correct])).entries()]
        .filter(([id, correct]) => !correct && canAsk(id)).map(([id]) => id),
      ...(original.guided ? { recovered: attempts.filter(attempt => Boolean(attempt.round) && attempt.correct).length } : {}),
    } : undefined;
    if (result) next = { ...next, tests: [...(next.tests ?? []), result].slice(-50) };
    next = scope === 'standalone' ? { ...next, quiz } : withRun(next, scope, { ...run!, quiz, ...(result && { result }) });
  }
  return next;
}
