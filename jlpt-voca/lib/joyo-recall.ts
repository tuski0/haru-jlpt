import { isKanaReading, previewReading, toHiragana } from './japanese.ts';
import type { KanjiMarks, Mark } from './joyo.ts';
import { displayedMeaning, type Word } from './vocabulary.ts';

export type ReadingCard = { word: string; readings: string[]; meaning: string };
export type RecallItem = { glyph: string; cards: readonly ReadingCard[] };
type Candidate = ReadingCard & { level: number };
const japanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u;
const rank = ['N5', 'N4', 'N3', 'N2', 'N1'];
// Prefer this familiar pair when both entries exist in the audited word list.
const introductory: Readonly<Record<string, readonly string[]>> = { 水: ['水', '水曜日'] };

export function buildReadingExamples(words: readonly Word[], allowed: ReadonlySet<string>): ReadonlyMap<string, readonly ReadingCard[]> {
  const grouped = new Map<string, Candidate[]>();
  for (const word of words) {
    if (word.readingOnly || word.typingDisabled || !word.ko.trim() || !japanese.test(word.w)) continue;
    const readings = [...new Set((word.cardReading ? [word.cardReading] : [word.r, ...(word.readings ?? [])]).filter(isKanaReading).map(toHiragana))];
    if (!readings.length) continue;
    const level = rank.findIndex(level => word.levels.includes(level));
    const candidate = { word: word.w, readings, meaning: displayedMeaning(word), level: level < 0 ? rank.length : level };
    const group = grouped.get(word.w) ?? [];
    group.push(candidate);
    grouped.set(word.w, group);
  }
  const byGlyph = new Map<string, Candidate[]>();
  for (const group of grouped.values()) {
    const head = group[0];
    // Never quiz a written homograph with one arbitrary pronunciation.
    if (group.some(other => other.readings.length !== head.readings.length || other.readings.some(r => !head.readings.includes(r)))) continue;
    const candidate = group.reduce((earlier, next) => earlier.level <= next.level ? earlier : next);
    for (const glyph of new Set(candidate.word)) {
      if (!allowed.has(glyph)) continue;
      const examples = byGlyph.get(glyph) ?? [];
      examples.push(candidate);
      byGlyph.set(glyph, examples);
    }
  }
  return new Map([...byGlyph].map(([glyph, choices]) => {
    const pins = introductory[glyph] ?? [];
    const priority = (word: string) => pins.includes(word) ? pins.indexOf(word) : pins.length;
    const sorted = choices.sort((a, b) =>
      priority(a.word) - priority(b.word) || a.level - b.level ||
      Number(b.word === glyph) - Number(a.word === glyph) ||
      [...a.word].length - [...b.word].length || a.word.localeCompare(b.word, 'ja'));
    const first = sorted[0];
    const distinct = sorted.slice(1).filter(card => !card.readings.some(r => first.readings.includes(r)));
    const second = distinct.find(card => pins.includes(card.word)) ??
      distinct.find(card => card.level === first.level && /[ぁ-ゖ]/u.test(card.word) !== /[ぁ-ゖ]/u.test(first.word)) ?? distinct[0];
    return [glyph, (second ? [first, second] : [first]).map(({ word, readings, meaning }) => ({ word, readings, meaning }))];
  }));
}

export function reviewReadingPlan(order: readonly string[], marks: KanjiMarks, examples: ReadonlyMap<string, readonly ReadingCard[]>, limit: number) {
  const pending = [...new Set(order)].filter(glyph => marks[glyph] === 'review');
  const available: RecallItem[] = [];
  for (const glyph of pending) {
    const cards = examples.get(glyph);
    if (cards?.length) available.push({ glyph, cards });
  }
  return { queue: available.slice(0, limit), remaining: Math.max(0, available.length - limit), withoutExamples: pending.length - available.length };
}

export function readingExampleFingerprint(cards: readonly ReadingCard[]): string {
  return JSON.stringify(cards.map(({ word, readings, meaning }) => [word, readings, meaning]));
}

export function gradeKanjiReading(card: ReadingCard, raw: string, romaji: boolean): boolean {
  const input = raw.trim();
  const response = romaji ? previewReading(input) : { kana: input, complete: isKanaReading(input) };
  return response.complete && card.readings.some(reading => toHiragana(reading) === toHiragana(response.kana));
}

/** The first miss stays in review, even if the next example is correct. */
export function recallMark(result: 'known' | 'miss', previousMiss: boolean, lastCard: boolean): Mark | undefined {
  if (result === 'miss') return 'review';
  return lastCard && !previousMiss ? 'seen' : undefined;
}
