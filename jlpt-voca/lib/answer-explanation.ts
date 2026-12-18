import { isKanaReading, previewReading, readingOptions, requiresKanjiSpelling, toHiragana } from './japanese.ts';
import type { Grade } from './progress.ts';
import type { Word } from './vocabulary.ts';

const key = (value: string) => toHiragana(value).replace(/[\s・]/gu, '');
export type MissReason = 'none' | 'skipped' | 'needs-kanji' | 'same-reading' | 'different';
export function missReason(
  grade: Grade, word: Word, raw: string, romaji: boolean,
  formsForReading: (reading: string) => readonly string[],
): MissReason {
  if (grade.correct) return 'none';
  const input = raw.trim().normalize('NFC');
  if (!input) return 'skipped';
  if (requiresKanjiSpelling(word)) {
    const readings = [...new Set([word.r, ...readingOptions(word)])].filter(isKanaReading);
    if (!/\p{Script=Han}/u.test(input)) {
      const draft = romaji ? previewReading(input) : { kana: input, complete: isKanaReading(input) };
      if (draft.complete && readings.some(reading => key(reading) === key(draft.kana))) return 'needs-kanji';
    } else if (readings.some(reading => formsForReading(reading).includes(input))) {
      return 'same-reading';
    }
  }
  return 'different';
}

export function vocabularyIssueUrl(word: Word): string {
  const details = new URLSearchParams({
    title: `[단어 오류] ${word.w}`,
    body: `- 카드 ID: ${word.id}\n- 표기: ${word.w}\n- 읽기: ${word.r}\n- 현재 뜻: ${word.ko}\n- 급수(비공식): ${word.levels.join(', ')}\n\n어떤 부분이 잘못됐나요?\n\n올바른 표기·읽기·뜻이나 참고 출처(선택):\n`,
  });
  return `https://github.com/tuski0/haru-jlpt/issues/new?${details}`;
}
