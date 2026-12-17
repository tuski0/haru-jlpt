import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carryCatalogAliases, catalogBatchIds, catalogDailyWords, type CatalogMap } from '../lib/catalog.ts';
import { emptyProgress } from '../lib/progress.ts';
import { isCorrectAnswer, type Word } from '../lib/vocabulary.ts';

const ids = Array.from({ length: 35 }, (_, i) => 'word' + i);
const changes: CatalogMap = {
  aliases: { word3: 'word6', word30: 'word1' }, retired: ['word8'], deferred: ['word0'],
  baseline: { N5: ids, N4: [], N3: [], N2: [], N1: [] },
};
const available = new Set(ids.filter(id => !(id in changes.aliases) && !changes.retired.includes(id)));

test('cleanup keeps old batch slots and removes redundant words from new batches', () => {
  assert.deepEqual(catalogBatchIds(changes, 'N5', 0, available, true), ids.slice(0, 30));
  const first = catalogBatchIds(changes, 'N5', 0, available);
  const second = catalogBatchIds(changes, 'N5', 1, available);
  assert.equal(first.at(-1), 'word0');
  assert.equal(first[0], 'word1');
  assert.equal(first.length, 28);
  assert.equal(first.filter(id => id === 'word6').length, 1);
  assert.ok(!first.includes('word8'));
  assert.deepEqual(second, ids.slice(31));
});
test('deferred launch cards stay in the course but outside the first daily block', () => {
  const original = ids.map(id => ({id} as Word));
  const words = catalogDailyWords(original, ['word0']);
  assert.equal(words[0].id, 'word1');
  assert.equal(words[30].id, 'word0');
  assert.equal(words.length, original.length);
});
test('historical quiz IDs and attempts are not overwritten by canonical card inheritance', () => {
  const state = {
    ...emptyProgress(), learned: {word3:true}, difficult: {word3:true},
    quiz:{ids:['word3'],index:0,wrong:[],round:0,attempts:[]},
    daily: {cards:{word3:{step:1,due:'2026-12-20',marked:true}},session:null,history:[]},
  };
  const mapped = carryCatalogAliases(state, changes.aliases);
  assert.equal(mapped.learned.word6, true);
  assert.equal(mapped.learned.word3, true);
  assert.equal(mapped.difficult.word6, true);
  assert.deepEqual(mapped.daily?.cards.word6, state.daily.cards.word3);
  assert.strictEqual(mapped.quiz, state.quiz);
});
test('spelling variants are data-defined and reading-only expressions cannot grade as spelling', () => {
  const word = {w:'足; 脚',spellings:['足','脚']} as Word;
  assert.equal(isCorrectAnswer('脚',word),true);
  assert.equal(isCorrectAnswer('足; 脚',word),false);
  assert.equal(isCorrectAnswer('脚',{...word,readingOnly:true}),false);
});
