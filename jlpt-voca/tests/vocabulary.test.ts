import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogBatchIds, type CatalogMap } from '../lib/catalog.ts';
import { isCorrectAnswer, questionHint, wordBatch, wordsForLevel, type Level, type Word } from '../lib/vocabulary.ts';
const words: Word[] = JSON.parse(readFileSync(new URL('../jlpt-words.json', import.meta.url), 'utf8')).words;
const map: CatalogMap = JSON.parse(readFileSync(new URL('../catalog-history.json', import.meta.url), 'utf8'));
const archived: Word[] = JSON.parse(readFileSync(new URL('../archived-words.json', import.meta.url), 'utf8')).words;

test('all cleaned levels stay ordered and retain old batch numbers without duplicates', () => {
  for (const [level, count] of Object.entries({N5:717,N4:667,N3:2134,N2:1871,N1:2686})) {
    const sorted = wordsForLevel(words, level as Level);
    assert.equal(sorted.length, count);
    assert.ok(sorted.every((word, i) => i === 0 || sorted[i-1].order[level] < word.order[level]));
    const batches = Array.from({length: Math.ceil(count/30)}, (_, i) => wordBatch(words, level as Level, i)).flat();
    assert.deepEqual(batches, sorted);
    const available = new Set(sorted.map(word => word.id));
    const stable = Array.from({length: Math.ceil(map.baseline[level as Level].length / 30)}, (_, i) => catalogBatchIds(map, level as Level, i, available));
    assert.ok(stable.every(group => group.length > 0 && group.length <= 30));
    assert.equal(stable.flat().length, count);
    assert.deepEqual(new Set(stable.flat()), available);
  }
});
test('every original ID is still addressable and no archived card is in the new selection', () => {
  const combined = new Set([...words, ...archived].map(word => word.id));
  assert.equal(combined.size, 8025);
  assert.deepEqual(combined, new Set(Object.values(map.baseline).flat()));
  assert.equal(archived.length, 64);
  const active = new Set(words.map(word => word.id));
  assert.ok(archived.every(word => !active.has(word.id)));
  assert.equal(Object.keys(map.aliases).length, 63);
  assert.ok(Object.values(map.aliases).every(id => active.has(id)));
});
test('grading requires the written form and normalizes whitespace and Unicode', () => {
  const word = {w:'食べる'} as Word;
  assert.equal(isCorrectAnswer(' 食べる ', word), true);
  assert.equal(isCorrectAnswer('たべる', word), false);
  assert.equal(isCorrectAnswer('か\u3099', {w:'が'} as Word), true);
});
test('ambiguous meanings require a distinguishing hint', () => {
  const one = {id:'1',ko:'그쪽',w:'そちら',r:'そちら'} as Word;
  const two = {id:'2',ko:'그쪽',w:'そっち',r:'そっち'} as Word;
  assert.equal(questionHint(one,[one,two]).eligible,false);
  assert.equal(questionHint(one,[one]).eligible,true);
});

test('incomplete grammar patterns remain cards and symbols use reading-only answers', () => {
  const grammar = words.find(word => word.id === '7feca1b5c5b03a77')!;
  const symbol = words.find(word => word.id === 'cfb2b7f04921d8c1')!;
  assert.equal(grammar.typingDisabled, true);
  assert.deepEqual(questionHint(grammar, [grammar]), { hint: '', eligible: false });
  assert.equal(symbol.readingOnly, true);
  assert.equal(isCorrectAnswer('×', symbol), false);
  assert.equal(questionHint(symbol, [symbol]).eligible, true);
});
