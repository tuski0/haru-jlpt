import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { editKana, expectedAnswer, gradeJapanese, isAnswerMode, previewReading, toHiragana, toKatakana } from '../lib/japanese.ts';
import { missReason, vocabularyIssueUrl } from '../lib/answer-explanation.ts';
import { flickDirection, flickGlyph } from '../lib/flick.ts';
import { buildSpellingIndex, lookupSpellings } from '../lib/spelling-candidates.ts';
import type { Word } from '../lib/vocabulary.ts';

const { words } = JSON.parse(readFileSync(new URL('../jlpt-words.json', import.meta.url), 'utf8')) as { words: Word[] };

test('words containing kanji require an accepted written form in both modes', () => {
  const { words: archived } = JSON.parse(readFileSync(new URL('../archived-words.json', import.meta.url), 'utf8')) as { words: Word[] };
  const word = archived.find(item => item.id === 'fedc0efe30dc1912')!;
  const sameSurface = words.filter(item => item.w === '紅葉');
  assert.equal(sameSurface.length, 2);
  for (const mode of ['reading', 'spelling'] as const) {
    assert.deepEqual(gradeJapanese(word, '紅葉', mode), { correct: true, answer: '紅葉' });
    for (const input of ['もみじ', 'コウヨウ', 'ﾓﾐｼﾞ', 'momiji', '']) {
      assert.deepEqual(gradeJapanese(word, input, mode), { correct: false, answer: '紅葉' });
    }
  }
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
  const word: Word = { id: 'akeru', w: 'あける', r: 'あける', readings: ['あける'], ko: '열다', levels: ['N5'], order: { N5: 1 } };
  assert.equal(gradeJapanese(word, 'akeru', 'reading').correct, true);
  assert.equal(gradeJapanese(word, 'akerus', 'reading').correct, false);
  assert.equal(gradeJapanese(word, 'akeru', 'spelling').correct, false);
  assert.equal(gradeJapanese(word, '開ける', 'reading').correct, false);
  assert.equal(gradeJapanese(word, 'あける', 'spelling').correct, true);
});


test('turning off automatic conversion accepts kana but not romanized input', () => {
  const target: Word = { id: 'au', w: 'あう', r: 'あう', readings: ['あう'], ko: '만나다', levels: ['N5'], order: { N5: 1 } };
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

test('wrong-answer feedback separates right reading, same-sound kanji, and unrelated answers', () => {
  const word = words.find(item => item.w === '会う')!;
  const index = buildSpellingIndex(words);
  const find = (reading: string) => lookupSpellings(index, reading);
  const reason = (input: string, romaji = true) =>
    missReason(gradeJapanese(word, input, 'reading', romaji), word, input, romaji, find);
  assert.equal(reason('あう'), 'needs-kanji');
  assert.equal(reason('アウ'), 'needs-kanji');
  assert.equal(reason('au'), 'needs-kanji');
  assert.equal(reason('au', false), 'different');
  assert.equal(reason('合う'), 'same-reading');
  assert.equal(reason('青'), 'different');
  assert.equal(reason('  '), 'skipped');
  assert.equal(reason('会う'), 'none');
});

test('word issue includes only public card data, not study activity', () => {
  const word = words.find(item => item.w === '会う')!;
  const url = new URL(vocabularyIssueUrl(word));
  assert.equal(url.origin + url.pathname, 'https://github.com/tuski0/haru-jlpt/issues/new');
  assert.match(url.searchParams.get('body')!, new RegExp(word.id));
  assert.equal(url.searchParams.get('title'), '[단어 오류] 会う');
  assert.equal(url.searchParams.size, 2);
});

test('every reviewed okurigana variant is accepted in strict grading and findable as a kana candidate', () => {
  const variants: { id: string; r: string; alsoAccept: string[] }[] = JSON.parse(readFileSync(new URL('../scripts/vocabulary-review-spellings.json', import.meta.url),'utf8'));
  const index = buildSpellingIndex(words);
  assert.equal(variants.length, 37);
  assert.equal(variants.reduce((sum, item) => sum + item.alsoAccept.length, 0), 44);
  for (const variant of variants) {
    const w = words.find(word => word.id === variant.id)!;
    for (const form of variant.alsoAccept) {
      assert.equal(gradeJapanese(w, form, 'spelling').correct, true, form);
      assert.ok(w.readings?.some(reading => lookupSpellings(index, reading).includes(form)), form);
    }
  }
});


test('learning forms accept per-word aliases without leaking them in quiz feedback', () => {
  const updates: { id: string; old: string; new: string }[] = JSON.parse(readFileSync(new URL('../scripts/preferred-spellings.json',import.meta.url),'utf8'));
  const index = buildSpellingIndex(words);
  for (const patch of updates) {
    const word = words.find(w => w.id === patch.id)!;
    assert.equal(word.w, patch.new);
    assert.equal(word.sourceHeadword, patch.old);
    for (const form of word.spellings ?? []) {
      assert.deepEqual(gradeJapanese(word, form, 'spelling'), { correct: true, answer: word.w }, word.id + ' ' + form);
    }
    assert.equal(expectedAnswer(word, 'spelling'), word.w);
    assert.ok(lookupSpellings(index, word.r).includes(word.w), word.id);
  }
  const breakfast = words.find(w => w.w === '朝ごはん')!;
  assert.deepEqual(new Set(lookupSpellings(index, breakfast.r)), new Set(['朝ごはん', '朝ご飯']));
  for (const right of ['朝ごはん','朝ご飯','朝御飯']) assert.deepEqual(gradeJapanese(breakfast,right), {correct:true, answer:'朝ごはん'});
  for (const wrong of ['あさごはん','朝ごばん','昼ごはん']) assert.equal(gradeJapanese(breakfast,wrong).correct, false);
  const amount = words.find(w => w.w === 'たくさん')!;
  assert.equal(gradeJapanese(amount, 'たくさん').correct, true);
  assert.equal(gradeJapanese(amount, '沢山').correct, true);
  assert.equal(gradeJapanese(words.find(w => w.w === '刷る')!, 'する').correct, false);
  assert.equal(gradeJapanese(words.find(w => w.w === '為る')!, '刷る').correct, false);
});


test('strict spelling distinguishes split prompts while still accepting true spelling variants', () => {
  const get=(written:string, reading:string)=>words.find(w=>w.w===written&&(w.cardReading??w.r)===reading)!;
  for (const [word,right,wrong] of [
    [get('足','あし'),'足','脚'], [get('脚','あし'),'脚','足'],
    [get('回る','まわる'),'回る','回す'], [get('回す','まわす'),'回す','回る'],
    [get('四角','しかく'),'四角','四角い'], [get('四角い','しかくい'),'四角い','四角'],
    [get('固い','かたい'),'固い','硬い'], [get('初め','はじめ'),'初め','始め'],
    [get('キログラム','きろぐらむ'),'キログラム','キロ'], [get('キロメートル','きろめーとる'),'キロメートル','キロ'],
    [get('絨毯','じゅうたん'),'絨毯','カーペット'],
  ] as const) {
    assert.equal(gradeJapanese(word,right).correct,true,right);
    assert.equal(gradeJapanese(word,wrong).correct,false,wrong);
    if (/\p{Script=Han}/u.test(right)) assert.equal(gradeJapanese(word,word.cardReading??word.r).correct,false);
  }
  for (const [written,reading,alternate] of [['川','かわ','河'],['丸い','まるい','円い'],['高校','こうこう','高等学校'],
      ['コンピューター','こんぴゅーたー','コンピュータ'],['朝ごはん','あさごはん','朝御飯']] as const) {
    assert.deepEqual(gradeJapanese(get(written,reading),alternate),{correct:true,answer:written});
  }
  const index=buildSpellingIndex(words);
  for (const [reading,right,wrong] of [['まわる','回る','回す'],['まわす','回す','回る'],
      ['きろ','キロ','キログラム'],['こうこう','高校','高等学校'],['かーぺっと','カーペット','絨毯']] as const) {
    assert.ok(lookupSpellings(index,reading).includes(right),right);
    assert.ok(!lookupSpellings(index,reading).includes(wrong),wrong);
  }
});
