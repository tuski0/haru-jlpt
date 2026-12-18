import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildReadingExamples, recallMark, reviewReadingPlan } from '../lib/joyo-recall.ts';
import type { Word } from '../lib/vocabulary.ts';

const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf-8'));

test('links real catalogue words and hides non-words or conflicting homographs from practice', () => {
  const { words } = read<{ words: Word[] }>('../jlpt-words.json');
  const allowed = new Set(read<string[]>('../lib/joyo-characters.json'));
  const examples = buildReadingExamples(words, allowed);
  assert.deepEqual(examples.get('水'), [
    { word: '水', readings: ['みず'], meaning: '물' },
    { word: '水曜日', readings: ['すいようび'], meaning: '수요일' },
  ]);
  assert.ok(examples.size > 1000 && examples.size <= allowed.size);
  for (const [glyph, cards] of examples) {
    assert.ok(allowed.has(glyph) && cards.length >= 1 && cards.length <= 2);
    for (const card of cards) {
      assert.ok(card.word.includes(glyph) && card.readings.length && card.meaning);
    }
  }
  const make = (id: string, w: string, r: string): Word => ({ id, w, r, ko: '뜻', levels: ['N4'], order: {} });
  const ambiguous = buildReadingExamples([
    make('1', '市場', 'しじょう'), make('2', '市場', 'いちば'),
    make('3', '場面', 'ばめん'), { ...make('4', '場所', 'ばしょ'), typingDisabled: true },
  ], new Set(['市', '場']));
  assert.equal(ambiguous.has('市'), false);
  assert.deepEqual(ambiguous.get('場')?.map(x => x.word), ['場面']);
});

test('reviews only flagged glyphs, keeping unmatched glyphs and limiting the batch', () => {
  const card = (word: string) => [{ word, readings: ['あ'], meaning: '뜻' }];
  const plan = reviewReadingPlan(['水', '火', '木', '金', '木'], { 水: 'seen', 火: 'review', 木: 'review', 金: 'review' },
    new Map([['水', card('水')], ['火', card('火')], ['木', card('木')]]), 1);
  assert.deepEqual(plan.queue.map(x => x.glyph), ['火']);
  assert.equal(plan.remaining, 1);
  assert.equal(plan.withoutExamples, 1);
  assert.equal(recallMark('known', false, false), undefined);
  assert.equal(recallMark('miss', false, false), 'review');
  assert.equal(recallMark('known', true, true), undefined);
  assert.equal(recallMark('known', false, true), 'seen');
});
