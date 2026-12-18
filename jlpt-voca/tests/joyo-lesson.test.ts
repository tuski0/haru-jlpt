import assert from 'node:assert/strict';
import test from 'node:test';
import { finishKanjiGlyph, readKanjiLesson, startKanjiLesson } from '../lib/joyo-lesson.ts';
import { gradeKanjiReading } from '../lib/joyo-recall.ts';

const a = new Set(['一', '二']);
const first = () => startKanjiLesson({ mode: 'study', stage: 0, page: 0, size: 10, glyphs: ['一', '二'] });

test('a paused lesson restores its saved batch, current question and grading state', () => {
  const draft = { ...first(), phase: 'feedback' as const, question: 1, missed: true, feedback: { word: '一つ', correct: false, input: 'ひと' } };
  assert.deepEqual(readKanjiLesson(JSON.stringify(draft), 'study', a), draft);
  assert.equal(readKanjiLesson(JSON.stringify(draft), 'review', a), undefined);
  assert.equal(readKanjiLesson(JSON.stringify({ ...draft, phase: 'feedback', feedback: undefined }), 'study', a), undefined);
  assert.equal(readKanjiLesson(JSON.stringify({ ...draft, glyphs: ['一', '一'] }), 'study', a), undefined);
});

test('one finished character advances inside the same batch and only the last produces a result', () => {
  const next = finishKanjiGlyph(first(), true);
  assert.deepEqual([next.index, next.phase, next.question, next.missed, next.reviewCount], [1, 'card', 0, false, 1]);
  const done = finishKanjiGlyph(next, false);
  assert.deepEqual([done.index, done.phase, done.reviewCount], [1, 'result', 1]);
});

test('kanji reading accepts kana and optionally romaji, not the written kanji or an unfinished prefix', () => {
  const water = { word: '水', readings: ['みず'], meaning: '물' };
  for (const reading of ['みず', 'ミズ', 'ﾐｽﾞ', 'mizu']) assert.equal(gradeKanjiReading(water, reading, true), true);
  assert.equal(gradeKanjiReading(water, 'mizu', false), false);
  assert.equal(gradeKanjiReading(water, '水', true), false);
  assert.equal(gradeKanjiReading(water, 'miz', true), false);
});
