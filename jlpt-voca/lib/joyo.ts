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

export function filterKanji(characters: readonly string[], readings: KanjiReadings, marks: KanjiMarks, filter: MarkFilter, query: string): string[] {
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
    if (!info) continue;
    const names = [...(info.on ?? []), ...(info.kun ?? [])].map(normalize);
    if (names.includes(needle)) exact.push(kanji);
    else if (names.some(variant => variant.startsWith(needle))) prefix.push(kanji);
    else if (names.some(variant => variant.includes(needle))) contains.push(kanji);
  }
  return [...exact, ...prefix, ...contains];
}
