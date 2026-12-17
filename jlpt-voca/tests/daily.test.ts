import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceDailyNew, beginDaily, dailyPlan, dailyStreak, gradeDaily, localDay, MASTERY_STEP, type DailyProgress } from '../lib/daily.ts';
import { emptyProgress } from '../lib/progress.ts';
import type { Word } from '../lib/vocabulary.ts';

const word = (id: string): Word => ({ id, w: id, r: id, ko: '뜻 ' + id, levels: ['N4'], order: { N4: 0 } });
const words = [word('約束'), word('予定')];
const right = { correct: true, answer: '約束' };
const wrong = { correct: false, answer: '約束' };
const d1 = '2026-12-17';
const d2 = '2026-12-18';
const d3 = '2026-12-21';
const d4 = '2026-12-28';
const session = (progress: DailyProgress) => progress.daily!.session!;

test('daily queue keeps source order, maximum 10 new and 10 review; existing fields survive', () => {
  const all = Array.from({ length: 30 }, (_, i) => word(String(i)));
  const progress = { ...emptyProgress(), batch: 3, learned: Object.fromEntries(all.slice(0, 14).map(w => [w.id, true])) };
  const started = beginDaily(progress, all, d1);
  assert.equal(started.batch, 3);
  assert.equal(started.learned, progress.learned);
  assert.deepEqual(session(started).newIds, all.slice(14, 24).map(w => w.id));
  assert.deepEqual(session(started).reviewIds, all.slice(0, 10).map(w => w.id));
  assert.equal(beginDaily(started, all, d1), started);
});

test('new session and marked cards resume from JSON, including on the next day', () => {
  const started = beginDaily(emptyProgress(), words, d1);
  const saved = JSON.parse(JSON.stringify(advanceDailyNew(started, d1, true))) as DailyProgress;
  assert.equal(beginDaily(saved, words, d2), saved);
  assert.equal(session(saved).newIndex, 1);
  assert.equal(saved.daily!.cards['約束'].marked, true);
  const finished = advanceDailyNew(saved, d2);
  assert.equal(session(finished).finished, true);
  assert.deepEqual(finished.daily!.history, [{ day: d2, fresh: 2, reviewed: 0, correct: 0 }]);
  assert.equal(dailyStreak(finished, d2), 1);
  assert.equal(dailyStreak(finished, '2026-12-19'), 1);
  assert.equal(dailyStreak(finished, '2026-12-20'), 0);
});

test('new words have no same-day review; spaced grades 1, 3, 7 days for mastery', () => {
  const list = words.slice(0, 1);
  let p = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1);
  assert.equal(p.daily!.cards['約束'].step, 0);
  assert.equal(beginDaily(p, list, d1), p);
  for (const [step, day] of [d2, d3, d4].entries()) {
    p = gradeDaily(beginDaily(p, list, day), right.answer, right, day);
    assert.equal(p.daily!.cards['約束'].step, step + 1);
    assert.equal(session(p).finished, true);
  }
  assert.equal(p.daily!.cards['約束'].step, MASTERY_STEP);
  assert.equal(p.daily!.cards['約束'].due, '2027-01-11');
  p = gradeDaily(beginDaily(p, list, '2027-01-11'), 'x', wrong, '2027-01-11');
  assert.deepEqual(p.daily!.cards['約束'], { step: 0, due: '2027-01-12', marked: true });
});

test('ambiguity eligibility follows the regular app and feedback is durable', () => {
  const list = [word('約束'), { ...word('予定'), r: '約定', ko: words[0].ko }];
  const progress = { ...emptyProgress(), learned: { '約束': true, '予定': true } };
  assert.deepEqual(dailyPlan(progress, list, d1).reviewIds, []);
  const start = beginDaily(progress, words, d1);
  const p = gradeDaily(start, 'bad', wrong, d1);
  assert.equal(session(p).reviewIndex, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(p)).daily.session.answers[0], { id: '約束', input: 'bad', correct: false, answer: '約束' });
});

test('local calendar date does not depend on ISO UTC offset', () => {
  assert.equal(localDay(new Date(2026, 11, 17, 0, 20)), d1);
});

test('review eligibility does not suppress new cards, and an empty day does not write', () => {
  const already = { ...emptyProgress(), learned: { '約束': true } };
  const plan = dailyPlan(already, words, d1, () => false);
  assert.deepEqual(plan.newIds, ['予定']);
  assert.deepEqual(plan.reviewIds, []);
  const p = advanceDailyNew(beginDaily(already, words, d1, () => false), d1);
  assert.equal(dailyPlan(p, words, d1, () => false), session(p));
  assert.equal(dailyPlan(p, words, d2, () => false).finished, true);
  assert.equal(beginDaily(p, words, d2, () => false), p);
});
