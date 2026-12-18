import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceDailyNew, beginDaily, completedStudyDays, gradeDaily } from '../lib/daily.ts';
import { classifyWord, emptyProgress } from '../lib/progress.ts';
import { acknowledgeExplanation, finishDailyLesson, finishWordbookLesson, keepWrittenQuestions, questionSet, recordQuizAnswer } from '../lib/study-cycle.ts';
const day = '2026-12-18';
const words = ['a','b','c'].map(id => ({ id, w:id, r:id, ko:id, levels:['N5'], order:{N5:1} }));
const right = { correct: true, answer:'a' };
const wrong = { correct: false, answer:'b' };
const all = () => true;
test('finishing a daily lesson atomically opens only eligible IDs in actual order without replacing a paused independent test', () => {
  const paused = { ...questionSet(['x','y'], 'practice'), index: 1 };
  let state = beginDaily({ ...emptyProgress(), quiz: paused }, words, day);
  for (const mark of [false,true,false]) state = advanceDailyNew(state, day, mark);
  assert.deepEqual(state.daily!.session!.reviewIds, ['b']);
  const next = finishDailyLesson(state, gradeDaily(state, '', wrong, day), id => id !== 'c');
  assert.deepEqual(next.courses!.daily!.quiz!.ids, ['a','b']);
  assert.deepEqual(next.quiz, paused);
  assert.deepEqual(completedStudyDays(next), [day]);
  const afterRight = recordQuizAnswer(next, 'daily', 'a','spelling', right, day);
  assert.equal(afterRight.courses!.daily!.quiz!.index, 1);
  const lastMiss = recordQuizAnswer(afterRight, 'daily', '','spelling', wrong, day);
  assert.deepEqual(lastMiss.courses!.daily!.result?.missedIds, ['b']);
  assert.deepEqual(lastMiss.quiz, paused);
  const resumed = JSON.parse(JSON.stringify(lastMiss));
  assert.equal(resumed.courses.daily.explanation.id, 'b');
  assert.equal(finishDailyLesson(resumed, resumed, all), resumed);
  const done = acknowledgeExplanation(resumed, 'daily');
  assert.equal(done.courses!.daily!.explanation, undefined);
  assert.equal(done.tests?.length, 1);
  assert.equal(done.quiz?.index, 1);
  assert.equal(done.daily, resumed.daily);
});
test('wordbook enters missed-only second pass, protects simultaneous quizzes, and schedules only graded misses', () => {
  const paused = questionSet(['standalone'], 'practice');
  const dailyRun = { day, cards: 1, reviewed: 0, quiz: questionSet(['a'], 'practice') };
  let state = { ...emptyProgress(), quiz: paused, courses: { daily: dailyRun }, phase: 'learn' } as import('../lib/daily.ts').DailyProgress;
  const ids = ['known','miss','last'];
  for (let i=0; i<ids.length; i++) state = finishWordbookLesson(state, classifyWord(state, ids, i!==1, day), ids, day, all);
  assert.deepEqual(state.courses!.batch!.quiz!.ids, ['miss']);
  assert.deepEqual(state.pending, []);
  const done = recordQuizAnswer(state,'batch','', 'spelling',wrong,day);
  assert.deepEqual(done.quiz,paused);
  assert.equal(done.courses!.daily,dailyRun);
  assert.deepEqual(Object.keys(done.daily!.cards), ['miss']);
  assert.equal(done.courses!.batch!.result!.total,1);
  assert.equal(recordQuizAnswer(done,'batch','','spelling',wrong,day),done);
});
test('zero eligible daily words and all-known wordbook lead to a meaningful course outcome without a phantom test', () => {
  const initial = beginDaily(emptyProgress(), words.slice(0,1), day);
  const done = finishDailyLesson(initial, advanceDailyNew(initial, day, false), () => false);
  assert.equal(done.courses?.daily?.quiz, null);
  assert.equal(done.courses?.daily?.cards, 1);
  const batch = { ...emptyProgress(), phase:'learn' as const };
  const result = finishWordbookLesson(batch, classifyWord(batch,['known'],true,day), ['known'],day,all);
  assert.equal(result.courses?.batch?.quiz,null);
  assert.deepEqual(result.pending,[]);
});

test('saved spelling queues skip unanswered reading-only cards in every course without touching spaced progress', () => {
  const quiz = { ...questionSet(['answered','removed','next','done'], 'practice'), index: 1,
    attempts: [{id:'answered', round:0, input:'その', correct:true, answer:'その'}] };
  const sample = {
    ...emptyProgress(), quiz, difficult: { removed:true }, daily: { session:null, history:[], cards:{ removed:{ step:1, due:day, marked:true } } },
    courses: {
      daily: { day, cards:2, reviewed:1, quiz },
      batch: { day, batch:0, cards:30, reviewed:0, quiz },
    },
  };
  const next = keepWrittenQuestions(sample, id => id === 'next' || id === 'done', day);
  assert.deepEqual(next.quiz?.ids, ['answered','next','done']);
  assert.equal(next.quiz?.index, 1);
  assert.equal(next.quiz?.attempts, quiz.attempts);
  assert.deepEqual(next.courses?.daily?.quiz?.ids, ['answered','next','done']);
  assert.deepEqual(next.courses?.batch?.quiz?.ids, ['answered','next','done']);
  assert.equal(next.daily, sample.daily);
  assert.equal(next.difficult, sample.difficult);
  assert.equal(keepWrittenQuestions(next, id => id === 'next' || id === 'done', day), next);
});

test('a saved guided retry with no eligible retry words resumes the normal cursor', () => {
  const quiz = { ...questionSet(['old','next'], 'practice'), guided:'recall' as const, round:1, wrong:['old'],
    attempts:[{id:'old', input:'', round:0, correct:false, answer:'old'}] };
  const state = keepWrittenQuestions({ ...emptyProgress(), quiz }, id => id === 'next', day);
  assert.equal(state.quiz?.index, 1);
  assert.equal(state.quiz?.round, 0);
  assert.deepEqual(state.quiz?.wrong, []);
  assert.equal(state.quiz?.attempts.length,1);
  const done = keepWrittenQuestions({ ...emptyProgress(), quiz }, () => false, day);
  assert.equal(done.quiz, null);
  assert.equal(done.tests?.[0].total, 1);
  assert.equal(done.tests?.[0].correct, 0);
  assert.deepEqual(done.tests?.[0].missedIds, []);
});
