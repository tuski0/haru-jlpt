export type KanjiReading = { on?: string[]; kun?: string[] };
export type KanjiReadings = Record<string, KanjiReading>;
export type Mark = 'seen' | 'review';
export type MarkFilter = 'all' | 'new' | Mark;
export type KanjiMarks = Partial<Record<string, Mark>>;

export function readKanjiMarks(raw: string | null, characters: ReadonlySet<string>): KanjiMarks {
  if (raw === null) return {};
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('잘못된 한자 학습 기록');
  return Object.fromEntries(Object.entries(value).filter(([key, mark]) =>
    characters.has(key) && (mark === 'seen' || mark === 'review')));
}

export function changeKanjiMark(marks: KanjiMarks, kanji: string, mark: Mark): KanjiMarks {
  const next = { ...marks };
  if (next[kanji] === mark) delete next[kanji];
  else next[kanji] = mark;
  return next;
}

const normalize = (value: string) => value.normalize('NFKC')
  .replace(/[ァ-ヶヽヾ]/gu, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
  .replace(/[\s.・-]/gu, '');

export function filterKanji(characters: readonly string[], readings: KanjiReadings, marks: KanjiMarks, filter: MarkFilter, query: string, korean: KoreanGlosses = {}): string[] {
  const needle = normalize(query);
  const exact: string[] = [], prefix: string[] = [], contains: string[] = [];
  for (const kanji of characters) {
    const mark = marks[kanji];
    if (filter !== 'all' && (filter === 'new' ? Boolean(mark) : mark !== filter)) continue;
    if (!needle || normalize(kanji) === needle || (kanji === '𠮟' && needle === '叱')) {
      exact.push(kanji);
      continue;
    }
    const info = readings[kanji];
    const koreanEntry = korean[kanji];
    const names = [
      ...(info?.on ?? []), ...(info?.kun ?? []),
      ...(koreanEntry ? [koreanGloss(kanji, korean), koreanEntry.hun, koreanEntry.eum] : []),
    ].filter(Boolean).map(normalize);
    if (names.includes(needle)) exact.push(kanji);
    else if (names.some(variant => variant.startsWith(needle))) prefix.push(kanji);
    else if (names.some(variant => variant.includes(needle))) contains.push(kanji);
  }
  return [...exact, ...prefix, ...contains];
}

export const KANJI_BATCH_LENGTH = 10;

// Start at the first set with a new glyph; after seeing every glyph in the
// stage, go back to the first explicitly marked review, if any.
export function resumeBatch(glyphs: readonly string[], marks: KanjiMarks, size = KANJI_BATCH_LENGTH): number {
  const unmarked = glyphs.findIndex(glyph => !marks[glyph]);
  const review = unmarked === -1 ? glyphs.findIndex(glyph => marks[glyph] === 'review') : -1;
  const index = unmarked >= 0 ? unmarked : review >= 0 ? review : 0;
  return kanjiPageFor(glyphs, glyphs[index], size) ?? 0;
}

export function kanjiPageFor(glyphs: readonly string[], glyph: string | undefined, size: number): number | undefined {
  const index = glyph ? glyphs.indexOf(glyph) : -1;
  return index < 0 ? undefined : Math.floor(index / size);
}

export type KoreanGlosses = Record<string, { hun: string; eum: string; usage?: 'japanese-reference' }>;

export function koreanGloss(glyph: string, glossary: KoreanGlosses): string {
  const entry = glossary[glyph];
  return entry?.hun && entry.eum ? `${entry.hun} ${entry.eum}` : '';
}
