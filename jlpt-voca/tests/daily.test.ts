import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceDailyNew, advanceReviewCard, beginDaily, beginExtraReview, dueReviews, dailyPlan, dailyStreak, gradeDaily, localDay, MASTERY_STEP, type DailyProgress } from '../lib/daily.ts';
import { nextRecall, scheduleRecall } from '../lib/spacing.ts';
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
  let p = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, true);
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

test('remembered new cards are not mastered: 3, 7, 14 days and three spaced successes', () => {
  const list = words.slice(0, 1);
  let p = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, false);
  const card = () => p.daily!.cards['約束'];
  assert.equal(card().due, '2026-12-20');
  assert.equal(card().step, 0);
  assert.equal(dailyPlan(p, list, d2).finished, true);
  for (const [step, expected] of ['2026-12-27', '2027-01-10', '2027-01-24'].entries()) {
    const day = card().due;
    p = gradeDaily(beginDaily(p, list, day), right.answer, right, day);
    assert.equal(card().step, step + 1);
    assert.equal(card().due, expected);
  }
  assert.equal(card().step, MASTERY_STEP);
});

test('self-rating after a typed grade changes the due date but cannot change the score', () => {
  const list = words.slice(0, 1);
  const already = { ...emptyProgress(), learned: { '約束': true } };
  for (const grade of [right, wrong]) {
    const graded = gradeDaily(beginDaily(already, list, d1), 'x', grade, d1);
    const changed = scheduleRecall(graded, '約束', d1, !grade.correct);
    assert.deepEqual(changed.daily!.history, graded.daily!.history);
    assert.deepEqual(session(changed).answers, session(graded).answers);
    assert.equal(changed.daily!.cards['約束'].due, grade.correct ? d2 : '2026-12-20');
    assert.equal(changed.daily!.cards['約束'].step, 0);
    assert.equal(Boolean(changed.difficult['約束']), grade.correct);
  }
});

test('ambiguous scheduled cards return as flashcards instead of disappearing or fabricating scores', () => {
  const list = words.slice(0, 1);
  const marked = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, true);
  const active = beginDaily(marked, list, d2, () => false);
  assert.deepEqual(session(active).reviewIds, ['約束']);
  assert.equal(advanceReviewCard(active, d1, true), active);
  const finished = advanceReviewCard(active, d2, true);
  assert.deepEqual(finished.daily!.history.at(-1), { day: d2, reviewed: 0, correct: 0, fresh: 0, cardReviews: 1 });
  assert.equal(finished.daily!.cards['約束'].due, d3);
  assert.deepEqual(finished.difficult, {});
});

test('review backlog sorts by overdue date, then difficult items; extra rounds exclude today’s answers', () => {
  const list = Array.from({ length: 13 }, (_, i) => word(String(i)));
  const cards = Object.fromEntries(list.map(({ id }) => [id, {
    due: id === '12' ? d1 : id === '11' ? d3 : d2, marked: id === '10', step: 0,
  }]));
  const saved = { ...emptyProgress(), daily: { cards, session: null, history: [] } };
  assert.deepEqual(dueReviews(saved, list, d2).slice(0, 3), ['12', '10', '0']);
  let p = beginDaily(saved, list, d2);
  assert.equal(beginExtraReview(p, list, d2), p);
  assert.equal(session(p).reviewIds.length, 10);
  for (let i = 0; i < 10; i++) p = gradeDaily(p, 'x', wrong, d2);
  const extra = beginExtraReview(p, list, d2);
  assert.deepEqual(session(extra).reviewIds, ['8', '9']);
  assert.equal(session(extra).newIds.length, 0);
  assert.equal(extra.daily!.history.length, 1);
  assert.equal(beginExtraReview(p, list, d3), p);
});

test('UTC calendar arithmetic crosses month, leap year, DST and year boundaries', () => {
  for (const [day, due] of [['2028-02-28', '2028-02-29'], ['2027-03-14', '2027-03-15'], ['2026-12-31', '2027-01-01']]) {
    assert.equal(nextRecall(undefined, day, false).due, due);
  }
  assert.equal(nextRecall(undefined, '2026-12-30', true).due, '2027-01-02');
});

test('remembering an existing card outside a review never erases or grants mastery', () => {
  for (const step of [1, 2, MASTERY_STEP]) {
    const card = { step, marked: false, due: d1 };
    assert.equal(nextRecall(card, d2, true, false).step, step);
    assert.equal(nextRecall(card, d2, false, false).step, 0);
  }
});
