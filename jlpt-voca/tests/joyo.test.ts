import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changeKanjiMark, filterKanji, kanjiPageFor, koreanGloss, readKanjiMarks, resumeBatch, type KanjiMarks } from '../lib/joyo.ts';

import { kanjiKeys, loadKanjiMarks, writeKanjiMark } from '../lib/joyo-storage.ts';

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const chars: string[] = json('../lib/joyo-characters.json');
const readings = json('../public/joyo-readings.json');
const strokes = json('../public/jlpt-kanji-strokes.json');

test('every official kanji is present once and has a reading and numbered diagram', () => {
  assert.equal(chars.length, 2136);
  assert.equal(new Set(chars).size, 2136);
  assert.deepEqual(Object.keys(readings), chars);
  assert.deepEqual(chars.slice(0, 5), ['亜', '哀', '挨', '愛', '曖']);
  assert.deepEqual(chars.slice(-4), ['惑', '枠', '湾', '腕']);
  assert.ok(chars.includes('𠮟'));
  assert.ok(!['叱', '辨', '辯', '瓣', '々'].some(variant => chars.includes(variant)));
  for (const kanji of chars) {
    assert.equal(Array.from(kanji).length, 1);
    assert.ok(readings[kanji].on?.length || readings[kanji].kun?.length);
    assert.ok(strokes[kanji].paths.length > 0);
    assert.equal(strokes[kanji].paths.length, strokes[kanji].labels.length);
    assert.ok(strokes[kanji].labels.every(([x, y]: number[]) => Number.isFinite(x) && Number.isFinite(y)));
  }
  assert.deepEqual(readings['水'], { on: ['スイ'], kun: ['みず', 'みず-'] });
  assert.equal(strokes['水'].paths.length, 4);
});

test('search is independent of grade and matches exact glyphs and normalized kana', () => {
  const search = (query: string) => filterKanji(chars, readings, {}, 'all', query);
  assert.deepEqual(search('𠮟'), ['𠮟']);
  assert.deepEqual(search('叱'), ['𠮟']);
  assert.deepEqual(search('水'), ['水']);
  assert.equal(search(' みず ')[0], '水');
  assert.ok(search('スイ').includes('水'));
  assert.deepEqual(search('ｽｲ'), search('すい'));
  assert.ok(search('たべる').includes('食'));
  assert.deepEqual(search('zzzx'), []);
});

test('independent marks sanitize restored records and can change, clear, and filter', () => {
  const valid = readKanjiMarks('{"水":"seen","火":"review","犬":"bad","叱":"seen","other":"seen"}', new Set(chars));
  assert.deepEqual(valid, { 水: 'seen', 火: 'review' });
  assert.deepEqual(filterKanji(chars, readings, valid, 'review', ''), ['火']);
  const changed = changeKanjiMark(valid, '水', 'review');
  assert.deepEqual(filterKanji(chars, readings, changed, 'review', 'みず'), ['水']);
  assert.deepEqual(changeKanjiMark(changed, '水', 'review'), { 火: 'review' });
  assert.equal(filterKanji(chars, readings, changed, 'new', '').length, 2134);
  assert.throws(() => readKanjiMarks('false', new Set(chars)));
});

test('MEXT stage memberships cover 1,026 unique kanji, leaving 1,110 ungraded Jōyō', () => {
  const grades: Record<string, string> = json('../lib/joyo-school-grades.json');
  assert.deepEqual(Object.values(grades).map(group => [...group].length), [80, 160, 200, 202, 193, 191]);
  assert.equal(grades[1].slice(0, 10), '一二三四五六七八九十');
  assert.ok(grades[4].includes('茨') && grades[4].includes('城'));
  assert.ok(grades[5].includes('紀'));
  assert.ok(grades[6].includes('胃'));
  const school = new Set([...Object.values(grades).join('')]);
  assert.equal(school.size, 1026);
  assert.equal(chars.filter(char => !school.has(char)).length, 1110);
});

test('resumeBatch prioritizes a set with an unmarked glyph before explicit review', () => {
  const numbers = '一二三四五六七八九十日月火水木'.split('');
  const first = Object.fromEntries(numbers.slice(0, 10).map(glyph => [glyph, 'seen'])) as KanjiMarks;
  first.三 = 'review';
  assert.equal(resumeBatch(numbers, first), 1);
  assert.equal(resumeBatch(numbers.slice(0, 10), first), 0);
  assert.equal(resumeBatch(numbers, {}), 0);
});

test('storage preserves old marks, combines simultaneous writes, and scopes accounts', () => {
  const map = new Map<string, string>();
  const storage = {
    get length() { return map.size; },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
  };
  const keys = kanjiKeys();
  const second = kanjiKeys('another:account');
  const allowed = new Set(chars);
  const old = '{"一":"seen","二":"seen"}';
  storage.setItem(keys.legacy, old);
  assert.deepEqual(loadKanjiMarks(storage, keys, allowed), { 一: 'seen', 二: 'seen' });
  writeKanjiMark('review', '三', storage, keys, allowed);
  writeKanjiMark(undefined, '一', storage, keys, allowed);
  writeKanjiMark('seen', '四', storage, keys, allowed);
  writeKanjiMark('review', '二', storage, second, allowed);
  assert.deepEqual(loadKanjiMarks(storage, keys, allowed), { 二: 'seen', 三: 'review', 四: 'seen' });
  assert.deepEqual(loadKanjiMarks(storage, second, allowed), { 二: 'review' });
  assert.equal(storage.getItem(keys.legacy), old);
});

test('Korean meaning and sound are searchable without changing Japanese readings', () => {
  const glossary = { 水: { hun: '물', eum: '수' }, 守: { hun: '지킬', eum: '수' } };
  assert.equal(koreanGloss('水', glossary), '물 수');
  assert.equal(koreanGloss('火', glossary), '');
  assert.deepEqual(filterKanji(chars, readings, {}, 'all', '물 수', glossary), ['水']);
  assert.equal(filterKanji(chars, readings, {}, 'all', 'みず', glossary)[0], '水');
});

test('lesson size changes anchor the saved glyph without reusing its old page', () => {
  const glyphs = [...'一二三四五六七八九十日月火水木金土'];
  assert.equal(kanjiPageFor(glyphs, '日', 10), 1);
  assert.equal(kanjiPageFor(glyphs, '日', 20), 0);
  assert.equal(kanjiPageFor(glyphs, '田', 10), undefined);
  assert.equal(resumeBatch(glyphs, Object.fromEntries(glyphs.slice(0, 10).map(g => [g, 'seen'])), 20), 0);
});
