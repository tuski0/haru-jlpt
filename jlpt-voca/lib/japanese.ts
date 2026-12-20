import { toHiragana as romanToHiragana } from 'wanakana';
import type { Grade } from './progress.ts';
import { isCorrectAnswer, writtenAnswerForms, type Word } from './vocabulary.ts';

export type AnswerMode = 'spelling' | 'reading';
export type KanaScript = 'hiragana' | 'katakana';
export type KanaEdit =
  | { type: 'insert'; text: string }
  | { type: 'backspace' | 'voice' | 'semiVoice' | 'small' };

export function isAnswerMode(value: unknown): value is AnswerMode {
  return value === 'spelling' || value === 'reading';
}

export function toHiragana(value: string): string {
  return value.normalize('NFKC').replace(/[ァ-ヶヽヾ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60)).normalize('NFC');
}

export function toKatakana(value: string): string {
  return value.normalize('NFKC').replace(/[ぁ-ゖゝゞ]/g, char => String.fromCharCode(char.charCodeAt(0) + 0x60)).normalize('NFC');
}

const normalizedReading = (value: string) => toHiragana(value).replace(/[\s・]/gu, '');

export const isKanaReading = (value: string): boolean => /^[ぁ-ゖゝゞー]+$/u.test(normalizedReading(value));

export function previewReading(raw: string): { kana: string; complete: boolean } {
  const input = toHiragana(raw).trim().toLowerCase().replace(/[‘’]/gu, "'");
  const kana = input.replace(/[a-z'-]+/gu, token => {
    // Non-IME mode handles words like konnichiha and terminal n. A double n
    // at the end (e.g. pann) is also a conventional way to type one ん.
    const roman = token.replace(/(^|[^n])nn$/u, '$1n');
    return romanToHiragana(roman, { convertLongVowelMark: false });
  });
  // Leave unsupported or unfinished fragments visible, and never grade just
  // their valid prefix (e.g. "akes" must not be graded as "あけ").
  return { kana, complete: isKanaReading(kana) };
}
export const readingOptions = (word: Word) => (word.cardReading ? [word.cardReading] : word.readings ?? []).filter(value => typeof value === 'string' && value.trim().length > 0);
export const requiresKanjiSpelling = (word: Word) => !word.readingOnly && /\p{Script=Han}/u.test(word.w);
const answerSpellings = (word: Word) => {
  const forms = writtenAnswerForms(word);
  return requiresKanjiSpelling(word) ? forms.filter(form => /\p{Script=Han}/u.test(form)) : forms;
};
// Accept a historical spelling without presenting it as another word to memorize.
const shownSpelling = (word: Word) => (word.sourceHeadword || word.cardReading) ? word.w.replace(/^[~〜]|[~〜]$/gu, '') : answerSpellings(word).join(' · ');
export const expectedAnswer = (word: Word, mode: AnswerMode): string =>
  mode === 'reading' && !requiresKanjiSpelling(word) ? readingOptions(word).join(' · ') : shownSpelling(word);

export function gradeJapanese(word: Word, input: string, mode: AnswerMode = 'spelling', romaji = true): Grade {
  const strict = requiresKanjiSpelling(word);
  if (mode === 'spelling' || strict) return {
    correct: strict ? answerSpellings(word).some(form => form.trim().normalize('NFC') === input.trim().normalize('NFC')) : isCorrectAnswer(input, word),
    answer: shownSpelling(word),
  };
  const draft = romaji ? previewReading(input) : { kana: input, complete: isKanaReading(input) };
  const reading = normalizedReading(draft.kana);
  const correct = draft.complete && readingOptions(word).some(stored => normalizedReading(stored) === reading);
  return { correct, answer: expectedAnswer(word, 'reading') };
}

const unvoiced = 'かきくけこさしすせそたちつてとはひふへほう';
const voiced = 'がぎぐげござじずぜぞだぢづでどばびぶべぼゔ';
const semi = 'ぱぴぷぺぽ';
const semiBase = 'はひふへほ';
const semiVoiced = 'ばびぶべぼ';
const smallBase = 'あいうえおつやゆよわかけ';
const smallKana = 'ぁぃぅぇぉっゃゅょゎゕゖ';

export function editKana(value: string, start: number, end: number, operation: KanaEdit, limit = 200): { text: string; caret: number } {
  const left = Math.max(0, Math.min(value.length, start));
  const right = Math.max(left, Math.min(value.length, end));

  if (operation.type === 'insert' || operation.type === 'backspace') {
    const prev = Array.from(value.slice(0, left)).at(-1);
    const removeAt = operation.type === 'backspace' && right === left && prev ? left - prev.length : left;
    const insertion = operation.type === 'insert' ? operation.text : '';
    const text = value.slice(0, removeAt) + insertion + value.slice(right);
    return text.length <= limit ? { text, caret: removeAt + insertion.length } : { text: value, caret: left };
  }

  const prev = Array.from(value.slice(0, left)).at(-1);
  if (!prev || right !== left) return { text: value, caret: left };
  const hira = toHiragana(prev);
  const swap = (from: string, to: string) => from.includes(hira) ? to[from.indexOf(hira)] : undefined;
  const replacement = operation.type === 'voice'
    ? swap(unvoiced, voiced) ?? swap(voiced, unvoiced) ?? swap(semi, semiVoiced)
    : operation.type === 'semiVoice'
      ? swap(semiBase, semi) ?? swap(semiVoiced, semi) ?? swap(semi, semiBase)
      : swap(smallBase, smallKana) ?? swap(smallKana, smallBase);
  if (!replacement) return { text: value, caret: left };
  const next = /\p{Script=Katakana}/u.test(prev) ? toKatakana(replacement) : replacement;
  return { text: value.slice(0, left - prev.length) + next + value.slice(right), caret: left - prev.length + next.length };
}
