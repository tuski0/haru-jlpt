import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changeKanjiMark, filterKanji, readKanjiMarks } from '../lib/joyo.ts';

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
