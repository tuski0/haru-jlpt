import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceDailyNew, advanceReviewCard, beginDaily, beginExtraReview, completedLessonTest, completedStudyDays, streakFromDays, dueReviews, dailyPlan, dailyStreak, gradeDaily, localDay, MASTERY_STEP, type DailyProgress } from '../lib/daily.ts';
import { nextRecall } from '../lib/spacing.ts';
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

test('daily queue keeps source order, maximum 30 new and 10 review; existing fields survive', () => {
  const all = Array.from({ length: 30 }, (_, i) => word(String(i)));
  const progress = { ...emptyProgress(), batch: 3, learned: Object.fromEntries(all.slice(0, 14).map(w => [w.id, true])),
    difficult: Object.fromEntries(all.slice(0, 14).map(w => [w.id, true])) };
  const started = beginDaily(progress, all, d1);
  assert.equal(started.batch, 3);
  assert.equal(started.learned, progress.learned);
  assert.deepEqual(session(started).newIds, all.slice(14).map(w => w.id));
  assert.deepEqual(session(started).reviewIds, all.slice(0, 10).map(w => w.id));
  assert.equal(beginDaily(started, all, d1), started);
});

test('new session and marked cards resume from JSON, including on the next day', () => {
  const started = beginDaily(emptyProgress(), words, d1);
  const saved = JSON.parse(JSON.stringify(advanceDailyNew(started, d1, true))) as DailyProgress;
  assert.equal(beginDaily(saved, words, d2), saved);
  assert.equal(session(saved).newIndex, 1);
  assert.deepEqual(saved.daily!.cards, {});
  assert.deepEqual(session(saved).reviewIds, ['約束']);
  const second = advanceDailyNew(saved, d2);
  assert.equal(session(second).finished, false);
  const finished = gradeDaily(second, 'x', wrong, d2);
  assert.equal(session(finished).finished, true);
  assert.deepEqual(finished.daily!.history, [{day: d1, fresh: 1, reviewed: 0, correct: 0}, { day: d2, fresh: 1, reviewed: 1, correct: 0 }]);
  assert.equal(dailyStreak(finished, d2), 2);
  assert.equal(dailyStreak(finished, '2026-12-19'), 2);
  assert.equal(dailyStreak(finished, '2026-12-20'), 0);
});

test('only first-pass misses enter the second test; its result sets the first due date', () => {
  let p = beginDaily(emptyProgress(), words, d1);
  p = advanceDailyNew(p, d1, true);
  p = advanceDailyNew(p, d1, false);
  assert.deepEqual(session(p).reviewIds, ['約束']);
  assert.deepEqual(p.daily!.cards, {});
  assert.deepEqual(p.learned, { '約束': true, '予定': true });
  const passed = gradeDaily(p, '約束', right, d1);
  assert.equal(passed.daily!.cards['約束'].due, '2026-12-20');
  assert.equal(passed.daily!.cards['約束'].step, 0);
  const missed = gradeDaily(p, 'x', wrong, d1);
  assert.equal(missed.daily!.cards['約束'].due, d2);
  assert.equal(missed.daily!.cards['予定'], undefined);
  assert.equal(session(missed).finished, true);
});

test('typed feedback is saved, with no same-day retry after the second test', () => {
  const initial = { ...emptyProgress(), learned: { '約束': true }, difficult: { '約束': true } };
  const p = gradeDaily(beginDaily(initial, words.slice(0, 1), d1), 'bad', wrong, d1);
  assert.equal(session(p).reviewIndex, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(p)).daily.session.answers[0], { id: '約束', input: 'bad', correct: false, answer: '約束' });
  assert.equal(beginExtraReview(p, words.slice(0, 1), d1), p);
});

test('local calendar date does not depend on ISO UTC offset', () => {
  assert.equal(localDay(new Date(2026, 11, 17, 0, 20)), d1);
});

test('review eligibility does not suppress new cards, and an empty day does not write', () => {
  const already = { ...emptyProgress(), learned: { '約束': true } };
  const plan = dailyPlan(already, words, d1);
  assert.deepEqual(plan.newIds, ['予定']);
  assert.deepEqual(plan.reviewIds, []);
  const p = advanceDailyNew(beginDaily(already, words, d1), d1);
  assert.equal(dailyPlan(p, words, d1), session(p));
  assert.equal(dailyPlan(p, words, d2).finished, true);
  assert.equal(beginDaily(p, words, d2), p);
});

test('known on first pass never enters the automatic review queue', () => {
  const list = words.slice(0, 1);
  const p = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, false);
  assert.deepEqual(p.daily!.cards, {});
  assert.equal(dailyPlan(p, list, d2).finished, true);
  assert.equal(dailyPlan(p, list, '2027-02-01').finished, true);
});

test('after the first test three spaced successes increase mastery', () => {
  const list = words.slice(0, 1);
  let p = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, true);
  p = gradeDaily(p, '約束', right, d1);
  const card = () => p.daily!.cards['約束'];
  assert.equal(card().due, '2026-12-20');
  for (const expected of ['2026-12-27', '2027-01-10', '2027-01-24']) {
    const day = card().due;
    p = gradeDaily(beginDaily(p, list, day), right.answer, right, day);
    assert.equal(card().due, expected);
  }
  assert.equal(card().step, MASTERY_STEP);
});

test('ambiguous scheduled cards return as flashcards instead of disappearing or fabricating scores', () => {
  const list = words.slice(0, 1);
  const marked = advanceDailyNew(beginDaily(emptyProgress(), list, d1), d1, true);
  const active = marked;
  assert.deepEqual(session(active).reviewIds, ['約束']);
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

test('new daily sessions are fixed at 30, but old in-progress sizes and order survive', () => {
  const all = Array.from({ length: 70 }, (_, i) => word(String(i)));
  assert.equal(dailyPlan(emptyProgress(), all, d1).newIds.length, 30);
  assert.equal(dailyPlan(emptyProgress(), all.slice(0, 7), d1).newIds.length, 7);
  for (const size of [10,20,50]) {
    const started = beginDaily(emptyProgress(), all, d1);
    session(started).newIds = all.slice(0,size).map(w => w.id);
    const paused = advanceDailyNew(started,d1);
    assert.equal(beginDaily(paused, all, d2), paused);
    assert.equal(session(paused).newIds.length,size);
    assert.equal(session(paused).newIndex,1);
  }
});

test('same-day test keeps completed new and review order, skips repeats and untestable cards, and survives extra study', () => {
  const p = { ...emptyProgress(), learned: { 복습: true }, difficult: { 복습: true } };
  const terms = [word('첫째'), word('둘째'), word('복습')];
  let progress = beginDaily(p, terms, d1);
  assert.deepEqual(completedLessonTest(progress, d1, () => true).ids, []);
  progress = advanceDailyNew(progress, d1, true);
  progress = advanceDailyNew(progress, d1, false);
  progress = advanceReviewCard(progress, d1, true);
  progress = advanceReviewCard(progress, d1, true);
  assert.deepEqual(completedLessonTest(progress, d1, id => id !== '둘째'), { ids: ['첫째', '복습'], excluded: 1 });
  assert.deepEqual(completedLessonTest(progress, d2, () => true).ids, []);
  const extra = beginExtraReview({ ...progress, difficult: { ...progress.difficult, 추가: true } }, [...terms, word('추가')], d1);
  assert.equal(extra.daily?.session?.extra, true);
  const completedExtra = advanceReviewCard(extra, d1, true);
  assert.deepEqual(completedLessonTest(completedExtra, d1, () => true).ids, ['첫째', '둘째', '복습']);
  assert.equal(streakFromDays([...completedStudyDays(progress), ...completedStudyDays(completedExtra), d2], d2), 2);
  assert.equal(streakFromDays([d1, d2, d2], '2026-12-19'), 2);
  assert.equal(streakFromDays([d1, d2], '2026-12-20'), 0);
});
