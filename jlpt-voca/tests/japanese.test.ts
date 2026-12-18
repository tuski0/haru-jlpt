import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { editKana, gradeJapanese, isAnswerMode, previewReading, toHiragana, toKatakana } from '../lib/japanese.ts';
import { flickDirection, flickGlyph } from '../lib/flick.ts';
import { buildSpellingIndex, lookupSpellings } from '../lib/spelling-candidates.ts';
import type { Word } from '../lib/vocabulary.ts';

const { words } = JSON.parse(readFileSync(new URL('../jlpt-words.json', import.meta.url), 'utf8')) as { words: Word[] };

test('written spelling and reading are independent, including real alternate readings', () => {
  const { words: archived } = JSON.parse(readFileSync(new URL('../archived-words.json', import.meta.url), 'utf8')) as { words: Word[] };
  const word = archived.find(item => item.id === 'fedc0efe30dc1912')!;
  const sameSurface = words.filter(item => item.w === '紅葉');
  assert.equal(sameSurface.length, 2);
  assert.ok(sameSurface.some(item => gradeJapanese(item, 'もみじ', 'reading').correct && !gradeJapanese(item, 'こうよう', 'reading').correct));
  assert.equal(gradeJapanese(word, '紅葉').correct, true);
  assert.equal(gradeJapanese(word, 'もみじ').correct, false);
  assert.equal(gradeJapanese(word, '紅葉', 'reading').correct, false);
  assert.equal(gradeJapanese(word, 'もみじ', 'reading').correct, true);
  assert.equal(gradeJapanese(word, 'コウヨウ', 'reading').correct, true);
  assert.equal(gradeJapanese(word, 'コウヨー', 'reading').correct, false);
  assert.deepEqual(gradeJapanese(word, 'ﾓﾐｼﾞ', 'reading'), { correct: true, answer: 'こうよう · もみじ' });
  assert.equal(gradeJapanese(word, '', 'reading').correct, false);
  assert.equal(gradeJapanese({ ...word, readings: undefined }, 'もみじ', 'reading').correct, false);
  assert.equal(isAnswerMode(null), false);
});

test('kana keys retain kana script when applying voice, semi-voice, and small forms', () => {
  assert.equal(toHiragana('カタカナ'), 'かたかな');
  assert.equal(toKatakana('ひらがな'), 'ヒラガナ');
  assert.deepEqual(editKana('は', 1, 1, { type: 'voice' }), { text: 'ば', caret: 1 });
  assert.deepEqual(editKana('パ', 1, 1, { type: 'voice' }), { text: 'バ', caret: 1 });
  assert.deepEqual(editKana('バ', 1, 1, { type: 'semiVoice' }), { text: 'パ', caret: 1 });
  assert.deepEqual(editKana('キヤ', 2, 2, { type: 'small' }), { text: 'キャ', caret: 2 });
  assert.deepEqual(editKana('きゃ', 2, 2, { type: 'small' }), { text: 'きや', caret: 2 });
});

test('kana input handles cursor insertion, selection replacement, and backspace', () => {
  assert.deepEqual(editKana('あお', 1, 1, { type: 'insert', text: 'い' }), { text: 'あいお', caret: 2 });
  assert.deepEqual(editKana('あいお', 1, 3, { type: 'insert', text: 'ぢ' }), { text: 'あぢ', caret: 2 });
  assert.deepEqual(editKana('あお', 2, 2, { type: 'backspace' }), { text: 'あ', caret: 1 });
  assert.deepEqual(editKana('あお', 0, 0, { type: 'backspace' }), { text: 'あお', caret: 0 });
});


test('romaji preview handles doubled consonants, digraphs, terminal n, and native kana', () => {
  for (const [raw, expected] of [
    ['gakkou', 'がっこう'], ['shippo', 'しっぽ'], ['chigau', 'ちがう'], ['tsuki', 'つき'],
    ['kyou', 'きょう'], ['konnichiha', 'こんにちは'], ['kanpai', 'かんぱい'], ['pan', 'ぱん'],
    ['pann', 'ぱん'], ["kan’yaku", 'かんやく'], ['ａｋｅｒｕ', 'あける'],
    ['ｺｰﾋｰ', 'こーひー'], ['あけru', 'あける'], ['ｎｎ', 'ん'],
  ]) assert.deepEqual(previewReading(raw), { kana: expected, complete: true });
  for (const raw of ['s', 'sh', 'akes', 'ａｋｅｓ', 'けr', 'あける。', '   ', '開ける']) {
    assert.equal(previewReading(raw).complete, false);
  }
  assert.equal(previewReading('akes').kana, 'あけs');
});

test('reading grade accepts romaji only when the generated reading matches the stored list', () => {
  const word = words.find(item => item.w === '開ける')!;
  assert.equal(gradeJapanese(word, 'akeru', 'reading').correct, true);
  assert.equal(gradeJapanese(word, 'akerus', 'reading').correct, false);
  assert.equal(gradeJapanese(word, 'akeru', 'spelling').correct, false);
  assert.equal(gradeJapanese(word, '開ける', 'reading').correct, false);
  assert.equal(gradeJapanese(word, '開ける', 'spelling').correct, true);
});


test('turning off automatic conversion accepts kana but not romanized input', () => {
  const target: Word = { id: 'au', w: '会う', r: 'あう', readings: ['あう'], ko: '만나다', levels: ['N5'], order: { N5: 1 } };
  assert.equal(gradeJapanese(target, 'au', 'reading', false).correct, false);
  assert.equal(gradeJapanese(target, 'あう', 'reading', false).correct, true);
  assert.equal(gradeJapanese(target, 'アウ', 'reading', false).correct, true);
  assert.equal(gradeJapanese(target, 'au', 'reading', true).correct, true);
});

test('kana candidates are dictionary-wide, exact and independent from the target answer', () => {
  const index = buildSpellingIndex(words);
  assert.deepEqual(new Set(lookupSpellings(index, previewReading('hashi').kana)), new Set(['橋', '箸', '端']));
  assert.deepEqual(lookupSpellings(index, 'ハシ'), lookupSpellings(index, 'はし'));
  assert.deepEqual(lookupSpellings(index, 'has'), []);
  assert.deepEqual(lookupSpellings(index, 'はしの'), []);
  const target = words.find(word => word.w === '会う')!;
  const variants = lookupSpellings(index, previewReading('au').kana);
  assert.ok(variants.includes('会う') && variants.includes('合う'));
  assert.equal(gradeJapanese(target, '合う', 'spelling').correct, false);
  assert.equal(gradeJapanese(target, '会う', 'spelling').correct, true);
  assert.equal(gradeJapanese(target, 'au', 'spelling').correct, false);
});

test('3×4 kana flick uses tap and four vowels, ignores empty directions, and supports katakana', () => {
  const shifts = [[0, 0], [-20, 3], [2, -21], [30, 2], [1, 22]] as const;
  assert.equal(shifts.map(([x, y]) => flickGlyph('あ', flickDirection(x, y), 'hiragana')).join(''), 'あいうえお');
  assert.equal(shifts.map(([x, y]) => flickGlyph('か', flickDirection(x, y), 'katakana')).join(''), 'カキクケコ');
  assert.equal(flickGlyph('や', 'left', 'hiragana'), '');
  assert.equal(flickGlyph('や', 'up', 'hiragana'), 'ゆ');
  assert.equal(flickGlyph('わ', 'up', 'hiragana'), 'ん');
  assert.equal(flickDirection(6, 5), 'tap');
});
