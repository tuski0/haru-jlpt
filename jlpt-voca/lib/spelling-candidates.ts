import { isKanaReading, toHiragana } from './japanese.ts';
import type { Word } from './vocabulary.ts';

const exactReadingKey = (value: string) => toHiragana(value).replace(/[\s・]/gu, '');
const bySpelling = new Intl.Collator('ja');

export function buildSpellingIndex(words: readonly Word[]): ReadonlyMap<string, readonly string[]> {
  const index = new Map<string, Set<string>>();
  for (const word of words) {
    if (word.readingOnly) continue;
    // Keep retired headwords searchable/gradable, but don't teach them again in IME suggestions.
    const oldHeads = new Set(word.sourceHeadword?.split(';').map(form => form.trim()));
    const forms = [word.w, ...(word.spellings ?? []).filter(form => !oldHeads.has(form))]
      .map(form => form.trim().normalize('NFC')).filter(Boolean);
    const readingsAndForms = word.spellingsByReading
      ? Object.entries(word.spellingsByReading)
      : [...new Set([word.r, ...(word.readings ?? [])])].map(reading => [reading, forms] as const);
    for (const [reading, candidates] of readingsAndForms) {
      if (!isKanaReading(reading)) continue;
      const key = exactReadingKey(reading);
      const matches = index.get(key) ?? new Set<string>();
      for (const form of candidates) matches.add(form);
      index.set(key, matches);
    }
  }
  // Candidate order depends on the spelling, never on the current quiz answer.
  return new Map([...index].map(([reading, forms]) => [reading, [...forms].sort(bySpelling.compare)]));
}

export function lookupSpellings(index: ReadonlyMap<string, readonly string[]>, reading: string): readonly string[] {
  return isKanaReading(reading) ? index.get(exactReadingKey(reading)) ?? [] : [];
}
