export type Level = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type Word = { id: string; w: string; r: string; readings?: string[]; ko: string; levels: string[]; order: Record<string, number>; note?: string; sourceHeadword?: string; spellings?: string[]; readingOnly?: boolean; typingDisabled?: boolean };
export function wordsForLevel(words: Word[], level: Level): Word[] {
  return words.filter(word => word.levels.includes(level)).sort((a, b) => a.order[level] - b.order[level]);
}
export function wordBatch(words: Word[], level: Level, batchIndex: number): Word[] {
  if (!Number.isInteger(batchIndex) || batchIndex < 0) return [];
  return wordsForLevel(words, level).slice(batchIndex * 30, (batchIndex + 1) * 30);
}
export function isCorrectAnswer(input: string, word: Word): boolean {
  const typed = input.trim().normalize('NFC');
  if (!typed || word.readingOnly) return false;
  return (word.spellings?.length ? word.spellings : [word.w]).some(spelling => spelling.trim().normalize('NFC') === typed);
}
export function questionHint(word: Word, levelWords: Word[]): { hint: string; eligible: boolean } {
  if (word.typingDisabled) return { hint: '', eligible: false };
  const matches = levelWords.filter(other => other.ko.trim() === word.ko.trim());
  if (matches.length < 2) return { hint: '', eligible: true };
  const chars = Array.from(word.r);
  const hint = `${chars[0]}・${chars.length}글자`;
  const unique = matches.filter(other => Array.from(other.r)[0] === chars[0] && Array.from(other.r).length === chars.length).length === 1;
  const exposes = word.w === word.r && chars.length <= 1;
  return { hint, eligible: unique && !exposes };
}

/** Written recall never turns reading-only symbols/grammar into questions. */
export function spellingQuestionHint(word: Word, levelWords: Word[]) {
  return word.readingOnly ? { hint: '', eligible: false } : questionHint(word, levelWords);
}
