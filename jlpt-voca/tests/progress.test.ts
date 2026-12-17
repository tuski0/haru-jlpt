import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeQuizIds, applyGrade, classifyWord, emptyProgress } from '../lib/progress.ts';
import { advanceDailyNew, beginDaily, dailyPlan, gradeDaily } from '../lib/daily.ts';
import type { Word } from '../lib/vocabulary.ts';

const ids = ['one', 'two'];
const list: Word[] = ids.map((id, i) => ({ id, w: id, r: id, ko: id, levels: ['N5'], order: { N5: i } }));
const day = '2026-12-30', tomorrow = '2026-12-31', later = '2027-01-02';
const learning = () => ({ ...emptyProgress(), phase: 'learn' as const });
const quiz = () => ({ ids, index: 0, wrong: [], round: 0, attempts: [] });
const right = { correct: true, answer: '弐' }, miss = { correct: false, answer: '壱' };

test('short batch queues only unknown words and does not schedule on the first pass', () => {
  const state = learning();
  const first = classifyWord(state, ids, false, day);
  assert.equal(first.position, 1);
  const last = classifyWord(first, ids, true, day);
  assert.deepEqual(last.learned, { one: true, two: true });
  assert.deepEqual(last.review, []);
  assert.deepEqual(last.difficult, { one: true });
  assert.deepEqual(last.pending, [0]);
  assert.equal(last.batch, 1);
  assert.equal(last.position, 0);
  assert.equal(last.phase, 'home');
  assert.equal(last.daily, undefined);
  assert.deepEqual(dailyPlan(last, list, day).reviewIds, ['one']);
  const reviewed = gradeDaily(beginDaily(last, list, day), '壱', right, day);
  assert.deepEqual(reviewed.difficult, {});
  assert.equal(reviewed.daily!.cards.one.due, later);
  assert.equal(reviewed.daily!.cards.two, undefined);
  assert.deepEqual(state, learning());
});

test('old review resumes at its saved cursor and accepts ratings without requeuing the batch', () => {
  const state = { ...emptyProgress(), phase: 'review' as const, review: ids, reviewIndex: 1,
    difficult: { one: true, two: true }, pending: [0], batch: 1 };
  const done = classifyWord(state, [], true, day);
  assert.equal(done.phase, 'home');
  assert.deepEqual(done.pending, [0]);
  assert.deepEqual(done.difficult, { one: true });
  assert.equal(done.daily!.cards.two.due, later);
  assert.equal(done.batch, 1);
});

test('saved quiz advances once, no immediate wrong round; previously running round 1 still works', () => {
  const state = { ...emptyProgress(), difficult: { two: true }, quiz: quiz() };
  const first = applyGrade(state, 'wrong', miss, day);
  assert.equal(first.quiz.index, 1);
  assert.deepEqual(first.quiz.attempts.map(a => a.input), ['wrong']);
  assert.deepEqual(first.quiz.wrong, ['one']);
  const resumed = JSON.parse(JSON.stringify(first));
  const done = applyGrade(resumed, '弐', right, day);
  assert.equal(done.quiz, null);
  assert.deepEqual(done.difficult, { one: true });
  assert.equal(done.daily!.cards.one.due, tomorrow);
  const retry = { ...resumed, quiz: { ...resumed.quiz, round: 1, index: 0 } };
  assert.deepEqual(activeQuizIds(retry.quiz), ['one']);
  assert.equal(applyGrade(retry, 'x', miss, day).quiz, null);
  assert.deepEqual(applyGrade(retry, '壱', right, day).difficult, { two: true });
});

test('library grades cannot silently grant mastery by repeatedly practicing early', () => {
  let p = classifyWord(learning(), ['one'], false, day);
  for (let i = 0; i < 5; i++) {
    p = applyGrade({ ...p, quiz: { ...quiz(), ids: ['one'] } }, '壱', right, day);
  }
  assert.equal(p.daily!.cards.one.step, 0);
  assert.equal(p.daily!.cards.one.due, later);
  const due = applyGrade({ ...p, quiz: { ...quiz(), ids: ['one'] } }, '壱', right, later);
  assert.equal(due.daily!.cards.one.step, 1);
  assert.equal(due.daily!.cards.one.due, '2027-01-09');
  const missed = applyGrade({ ...due, quiz: { ...quiz(), ids: ['one'] } }, 'x', miss, later);
  assert.deepEqual(missed.daily!.cards.one, { step: 0, marked: true, due: '2027-01-03' });
});

test('a paused daily lesson skips only pending cards already rated in a batch', () => {
  const started = beginDaily(learning(), list, day);
  const batch = classifyWord(started, ids, true, day);
  assert.deepEqual(batch.daily!.session!.newIds, ['two']);
  assert.deepEqual(started.daily!.session!.newIds, ids);
  const allCovered = classifyWord(batch, ids, false, day);
  assert.equal(allCovered.daily!.session, null);
  assert.deepEqual(allCovered.daily!.history, []);

  const active = beginDaily({ ...learning(), learned: { two: true }, difficult: { two: true } }, list, day);
  const oneDone = advanceDailyNew(active, day, true);
  const afterBatch = applyGrade({ ...oneDone, quiz: { ...quiz(), ids: ['two'] } }, '弐', right, day);
  assert.equal(afterBatch.daily!.session!.finished, false);
  assert.deepEqual(afterBatch.daily!.session!.newIds, ['one']);
  assert.deepEqual(afterBatch.daily!.session!.reviewIds, ['one']);
  const finished = gradeDaily(afterBatch, '壱', right, day);
  assert.equal(finished.daily!.session!.finished, true);
  assert.deepEqual(finished.daily!.history, [{ day, fresh: 1, reviewed: 1, correct: 1 }]);
});

test('correct optional practice of an already known word creates no schedule', () => {
  const p = classifyWord(learning(), ['one'], true, day);
  const graded = applyGrade({ ...p, quiz: { ...quiz(), ids: ['one'] } }, '壱', right, day);
  assert.equal(graded.daily, undefined);
  assert.deepEqual(graded.pending, []);
});

test('standalone tests start cold and save a score without altering daily progress', () => {
  const daily = { cards: {}, session: null, history: [] };
  const original = { ...emptyProgress(), daily, quiz: { ...quiz(), kind: 'practice' as const } };
  const partial = applyGrade(original, 'unknown', miss, day);
  assert.equal(partial.daily, daily);
  assert.equal(partial.quiz?.index, 1);
  const done = applyGrade(partial, '弐', right, day);
  assert.equal(done.daily, daily);
  assert.deepEqual(done.learned, {});
  assert.deepEqual(done.difficult, {});
  assert.equal(done.quiz, null);
  assert.deepEqual(done.tests, [{ day, correct: 1, total: 2, missedIds: ['one'] }]);
});

test('guided recall previews groups of five, retries only misses once, and preserves daily and batch state', () => {
  const ids = Array.from({ length: 12 }, (_, n) => String(n));
  const original = beginDaily(learning(), list, day);
  let p: typeof original = { ...original, quiz: { ...quiz(), ids, kind: 'practice', guided: 'preview' } };
  const preview = (offset: number) => {
    assert.equal(p.quiz?.guided, 'preview');
    assert.equal(p.quiz?.index, offset);
    assert.deepEqual(p.quiz?.wrong, []);
    assert.equal(applyGrade(p, 'skip', miss, day), p);
    p = { ...p, quiz: { ...p.quiz!, guided: 'recall' } };
  };
  const answer = (id: string, correct: boolean) => {
    const resumed = JSON.parse(JSON.stringify(p));
    assert.equal(activeQuizIds(resumed.quiz)[resumed.quiz.index], id);
    p = applyGrade(resumed, correct ? 'ok' : '', correct ? right : miss, day);
  };
  preview(0);
  ids.slice(0, 5).forEach(id => answer(id, !['1', '3'].includes(id)));
  assert.deepEqual(activeQuizIds(p.quiz!), ['1', '3']);
  answer('1', true);
  answer('3', false);
  preview(5);
  ids.slice(5, 10).forEach(id => answer(id, true));
  preview(10);
  answer('10', false);
  answer('11', true);
  answer('10', true);
  assert.equal(p.quiz, null);
  assert.deepEqual(p.tests, [{ day, correct: 9, total: 12, missedIds: ['3'], recovered: 2 }]);
  assert.deepEqual({ ...p, tests: undefined }, { ...original, tests: undefined });
});

test('a full 50-word guided set has ten previews, at most 50 retries, and never loops on a miss', () => {
  const ids = Array.from({ length: 50 }, (_, n) => String(n));
  let p: ReturnType<typeof emptyProgress> = { ...emptyProgress(), quiz: { ...quiz(), ids, kind: 'practice', guided: 'preview' } };
  let previews = 0;
  for (let i = 0; i < 100; i++) {
    if (p.quiz?.guided === 'preview') {
      previews++;
      p.quiz = { ...p.quiz, guided: 'recall' };
    }
    assert.ok(p.quiz);
    p = applyGrade(p, '', miss, day);
  }
  assert.equal(previews, 10);
  assert.equal(p.quiz, null);
  assert.deepEqual(p.tests, [{ day, correct: 0, total: 50, missedIds: ids, recovered: 0 }]);
});
