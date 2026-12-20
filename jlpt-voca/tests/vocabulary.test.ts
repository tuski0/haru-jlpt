import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProgress } from '../lib/progress.ts';
import { carryCatalogAliases, catalogBatchIds, catalogDailyWords, type CatalogMap } from '../lib/catalog.ts';
import { buildWordSearchForms, displayedMeaning, displayedReading, isCorrectAnswer, questionHint, wordBatch, wordsForLevel, type Level, type Word } from '../lib/vocabulary.ts';
const words: Word[] = JSON.parse(readFileSync(new URL('../jlpt-words.json', import.meta.url), 'utf8')).words;
const map: CatalogMap & { bundleReuses: Record<string,string>; splitParents: Record<string,string> } = JSON.parse(readFileSync(new URL('../catalog-history.json', import.meta.url), 'utf8'));
const bundles: { id: string; old: string; head: string; reading: string; reuse?: string }[] = JSON.parse(readFileSync(new URL('../scripts/combined-headwords.json', import.meta.url), 'utf8'));
const archived: Word[] = JSON.parse(readFileSync(new URL('../archived-words.json', import.meta.url), 'utf8')).words;

test('all cleaned levels stay ordered and retain old batch numbers without duplicates', () => {
  for (const [level, count] of Object.entries({N5:719,N4:670,N3:2134,N2:1872,N1:2686})) {
    const sorted = wordsForLevel(words, level as Level);
    assert.equal(sorted.length, count);
    assert.ok(sorted.every((word, i) => i === 0 || sorted[i-1].order[level] < word.order[level]));
    const batches = Array.from({length: Math.ceil(count/30)}, (_, i) => wordBatch(words, level as Level, i)).flat();
    assert.deepEqual(batches, sorted);
    const available = new Set(sorted.map(word => word.id));
    const extra = map.supplements?.[level as Level] ?? [];
    const stable = Array.from({length: Math.ceil(map.baseline[level as Level].length / 30) + Math.ceil(extra.length / 30)}, (_, i) => catalogBatchIds(map, level as Level, i, available));
    assert.ok(stable.every(group => group.length > 0 && group.length <= 30));
    assert.equal(stable.flat().length, count);
    assert.deepEqual(new Set(stable.flat()), available);
  }
});
test('every original ID is still addressable and no archived card is in the new selection', () => {
  const combined = new Set([...words, ...archived].map(word => word.id));
  assert.equal(combined.size, 8028);
  assert.deepEqual(combined, new Set([...Object.values(map.baseline).flat(), ...Object.keys(map.splitParents)]));
  assert.equal(archived.length, 67);
  const active = new Set(words.map(word => word.id));
  assert.ok(archived.every(word => !active.has(word.id)));
  assert.equal(Object.keys(map.aliases).length, 66);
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


test('the complete live deck shows one reviewed display per former bundle', () => {
  assert.equal(bundles.length, 28);
  assert.ok(words.every(w => !/[;；、,/／|｜・()（）\[\]{} ]/u.test(w.w)));
  assert.equal(new Set(words.map(w => `${w.w}/${displayedReading(w)}`)).size, words.length);
  for (const { id, head, reading, reuse } of bundles) {
    const word = words.find(e => e.id === (reuse ?? id))!;
    assert.equal(word.w, head);
    assert.equal(displayedReading(word), reading);
    assert.ok(word.note);
    if (reuse) assert.equal(archived.find(w => w.id === id)?.w, head);
  }
});

test('new sibling cards are selectable but never marked learned by old progress', () => {
  const word = words.find(w => w.w === '足' && displayedReading(w) === 'あし')!;
  const sibling = words.find(w => w.w === '脚' && displayedReading(w) === 'あし')!;
  assert.equal(word.id, 'fb92754fa03e49ec');
  assert.equal(map.splitParents[sibling.id], word.id);
  assert.notEqual(sibling.id, word.id);
  assert.equal(displayedMeaning(word), '발 (발목 아래)');
  assert.match(displayedMeaning(sibling), /받침 다리/u);
  const saved = { ...emptyProgress(), learned: {[word.id]:true}, difficult: {}, daily: {cards:{},session:null,history:[]} };
  const later = carryCatalogAliases(saved,map.aliases);
  assert.equal(later.learned[word.id], true);
  assert.equal(later.learned[sibling.id], undefined);
  const available=new Set(wordsForLevel(words,'N5').map(w=>w.id));
  const daily=catalogDailyWords(wordsForLevel(words,'N5'),map.deferred,map.splitParents);
  const card=daily.findIndex(w=>w.id===word.id);
  assert.equal(daily[card+1]?.id,sibling.id);
  const initial=map.baseline.N5.indexOf(word.id);
  assert.ok(catalogBatchIds(map,'N5',Math.floor(initial/30),available).includes(word.id));
  assert.ok(!catalogBatchIds(map,'N5',Math.floor(initial/30),available).includes(sibling.id));
  const tail = Math.ceil(map.baseline.N5.length/30);
  assert.ok(catalogBatchIds(map,'N5',tail,available).includes(sibling.id));
  assert.deepEqual(catalogBatchIds(map,'N5',tail,available,true),[]);
});

test('reusing a word in a second grade replaces the old slot without shifting it', () => {
  for (const [grade,old] of [['N2','4d13a19f554ed6b4'],['N3','4b69608e4d18fed8'],['N4','6fa650022a9bdc85']] as const) {
    const pos=map.baseline[grade].indexOf(old), index=Math.floor(pos/30);
    const active=new Set(wordsForLevel(words,grade).map(w=>w.id));
    const prior={...map,aliases:Object.fromEntries(Object.entries(map.aliases).filter(([key])=>key!==old))};
    const priorGroup=catalogBatchIds(prior,grade,index,new Set([...active,old]));
    assert.deepEqual(catalogBatchIds(map,grade,index,active),priorGroup.map(id=>id===old ? map.bundleReuses[old] : id));
  }
});


test('literal wordbook search finds the split word rather than its parent, while shared readings and abbreviations remain findable', () => {
  const grade = (level: Level, query: string) => {
    const cards = wordsForLevel(words, level);
    const forms = buildWordSearchForms(cards);
    return cards.filter(word => forms(word).includes(query)).map(word => word.w);
  };
  for (const [level, first, second] of [['N5','足','脚'],['N4','回る','回す'],['N5','初め','始め']] as const) {
    assert.ok(grade(level, second).includes(second));
    assert.ok(!grade(level, second).includes(first));
  }
  assert.deepEqual(grade('N5','あし'),['足','脚']);
  assert.deepEqual(new Set(grade('N5','キロ')),new Set(['キログラム','キロメートル']));
});
