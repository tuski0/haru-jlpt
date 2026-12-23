import { logStudy, type DailyProgress } from './daily.ts';
import { recordFirstPass } from './spacing.ts';
import { UNIT_SIZE } from './study-size.ts';
import { questionSet, recordQuizAnswer, type SavedExplanation } from './study-cycle.ts';
import type { Grade, Quiz, TestResult } from './progress.ts';
import type { AnswerMode } from './japanese.ts';
import type { Word } from './vocabulary.ts';

export type UnitMode = 'cards' | 'test';
export type Unit = { number: number; start: number; end: number; ids: string[] };
export type UnitState = {
  cards?: { ids: string[]; index: number; known: number };
  test?: { quiz: Quiz | null; explanation?: SavedExplanation; result?: TestResult; best?: TestResult };
};
export type UnitBook = { rounds: Record<number, UnitState>; last: Partial<Record<UnitMode, number>> };

// Every unit, in either tab, comes from the same ordered catalog, not learned
// flags or today's queue. The exact IDs are snapshotted when a run starts.
export function makeUnits(words: readonly Word[]): Unit[] {
  const units: Unit[] = [];
  for (let i = 0; i < words.length; i += UNIT_SIZE) {
    const ids = words.slice(i, i + UNIT_SIZE).map(word => word.id);
    units.push({ number: units.length + 1, start: i + 1, end: i + ids.length, ids });
  }
  return units;
}
function setUnit(p: DailyProgress, n: number, mode: UnitMode, changes: Partial<UnitState>): DailyProgress {
  return { ...p, units: { rounds: { ...p.units?.rounds, [n]: { ...p.units?.rounds[n], ...changes } }, last: { ...p.units?.last, [mode]: n } } };
}
export function beginUnit(p: DailyProgress, unit: Unit, mode: UnitMode, eligible: (id:string) => boolean): DailyProgress {
  const run = p.units?.rounds[unit.number];
  if (mode === 'cards') {
    const old = run?.cards;
    return setUnit(p, unit.number, mode, { cards: old && old.index < old.ids.length ? old : { ids: [...unit.ids], index: 0, known: 0 } });
  }
  if (run?.test?.quiz || run?.test?.explanation) return setUnit(p, unit.number, mode, { test: run.test });
  const ids = unit.ids.filter(eligible);
  return ids.length ? setUnit(p, unit.number, mode, { test: { quiz: questionSet(ids,'practice'), best: run?.test?.best ?? run?.test?.result } }) : p;
}
export function rateUnit(p: DailyProgress, n: number, expectedId: string, known: boolean, day: string): DailyProgress {
  const cards = p.units?.rounds[n]?.cards;
  if (!cards || cards.ids[cards.index] !== expectedId) return p;
  // Do not replace any reserved IDs in an open daily session.
  return setUnit(logStudy(recordFirstPass(p,expectedId,known),day,'unitCards'), n, 'cards',
    { cards: { ...cards, index: cards.index + 1, known: cards.known + Number(known) } });
}
export function gradeUnit(p: DailyProgress, n: number, expectedId: string, input: string, mode: AnswerMode, grade: Grade, day: string): DailyProgress {
  const t = p.units?.rounds[n]?.test;
  if (!t?.quiz || t.explanation || t.quiz.ids[t.quiz.index] !== expectedId) return p;
  const next = recordQuizAnswer({ ...p, quiz: t.quiz, quizExplanation: undefined }, 'standalone', input, mode, grade, day);
  const result = !next.quiz ? next.tests?.at(-1) : undefined;
  const previousBest = t.best ?? t.result;
  const best = result && (!previousBest || result.correct * previousBest.total >= previousBest.correct * result.total)
    ? result : previousBest;
  return setUnit({ ...next, quiz: p.quiz, quizExplanation: p.quizExplanation }, n, 'test',
    { test: { quiz: next.quiz, explanation: next.quizExplanation, result, best } });
}
export function dismissUnitFeedback(p: DailyProgress, n: number): DailyProgress {
  const t = p.units?.rounds[n]?.test;
  return t?.explanation ? setUnit(p,n,'test',{ test: { ...t, explanation: undefined } }) : p;
}

// Count unique catalog words already seen, including the daily route. A repeat
// keeps its own cursor without resetting this overall learning progress.
export function unitSummary(p: DailyProgress, unit: Unit, mode: UnitMode, eligible: (id:string)=>boolean) {
  const state = p.units?.rounds[unit.number];
  if (mode === 'cards') {
    const count = unit.ids.length;
    const seen = unit.ids.filter(id => !!(p.learned[id] || p.daily?.cards[id])).length;
    const run = state?.cards;
    const active = !!run && run.index < run.ids.length;
    return { count, seen, active, done: seen === count, cursor: active ? run.index : seen, best: undefined };
  }
  const test = state?.test;
  const quiz = test?.quiz;
  const count = quiz?.ids.length ?? unit.ids.filter(eligible).length;
  const active = !!quiz || !!test?.explanation;
  const best = test?.best ?? test?.result;
  return { count, seen: 0, active, done: !!best, cursor: quiz?.index ?? (active ? count : 0), best };
}
