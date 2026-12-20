export type Level = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type Word = { id: string; w: string; r: string; readings?: string[]; ko: string; levels: string[]; order: Record<string, number>; note?: string; sourceHeadword?: string; derivedFrom?: string; cardReading?: string; studyMeaning?: string; spellings?: string[]; testSpellings?: string[]; spellingsByReading?: Record<string, string[]>; readingOnly?: boolean; typingDisabled?: boolean };
export function wordsForLevel(words: Word[], level: Level): Word[] {
  return words.filter(word => word.levels.includes(level)).sort((a, b) => a.order[level] - b.order[level]);
}
export function wordBatch(words: Word[], level: Level, batchIndex: number): Word[] {
  if (!Number.isInteger(batchIndex) || batchIndex < 0) return [];
  return wordsForLevel(words, level).slice(batchIndex * 30, (batchIndex + 1) * 30);
}
export const displayedReading = (word: Word) => word.cardReading ?? word.r;
export const displayedMeaning = (word: Word) => word.studyMeaning ?? word.ko;
export const writtenAnswerForms = (word: Word): readonly string[] =>
  word.testSpellings?.length ? word.testSpellings : word.spellings?.length ? word.spellings : [word.w];
/** Search true spelling variants, not the separate words they once shared a card with. */
export function buildWordSearchForms(words: readonly Word[]) {
  const children = new Map<string, Set<string>>();
  for (const word of words) {
    if (!word.derivedFrom) continue;
    const forms = children.get(word.derivedFrom) ?? new Set<string>();
    forms.add(word.w);
    children.set(word.derivedFrom, forms);
  }
  return (word: Word): readonly string[] =>
    [word.w, word.r, word.ko, displayedReading(word), displayedMeaning(word),
      ...(word.spellings ?? []).filter(form => !children.get(word.id)?.has(form)),
      ...(word.readings ?? [])];
}

export function isCorrectAnswer(input: string, word: Word): boolean {
  const typed = input.trim().normalize('NFC');
  if (!typed || word.readingOnly) return false;
  return writtenAnswerForms(word).some(spelling => spelling.trim().normalize('NFC') === typed);
}
export function questionHint(word: Word, levelWords: Word[]): { hint: string; eligible: boolean } {
  if (word.typingDisabled) return { hint: '', eligible: false };
  const matches = levelWords.filter(other => displayedMeaning(other).trim() === displayedMeaning(word).trim());
  if (matches.length < 2) return { hint: '', eligible: true };
  const chars = Array.from(displayedReading(word));
  const hint = `${chars[0]}・${chars.length}글자`;
  const unique = matches.filter(other => Array.from(displayedReading(other))[0] === chars[0] && Array.from(displayedReading(other)).length === chars.length).length === 1;
  const exposes = word.w === displayedReading(word) && chars.length <= 1;
  return { hint, eligible: unique && !exposes };
}

/** Written recall never turns reading-only symbols/grammar into questions. */
export function spellingQuestionHint(word: Word, levelWords: Word[]) {
  return word.readingOnly ? { hint: '', eligible: false } : questionHint(word, levelWords);
}
