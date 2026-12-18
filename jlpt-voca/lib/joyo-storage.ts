import { readKanjiMarks, type KanjiMarks, type Mark } from './joyo.ts';

type BrowserStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>;

// Old builds stored one map per account. It remains readable without migration,
// time-of-write races, or mutating an older installation's records.
export function kanjiKeys(account?: string) {
  const scope = account ?? 'local';
  return {
    legacy: `haru-jlpt-kanji-progress-v1:${scope}`,
    prefix: `haru-jlpt-kanji-mark-v2:${encodeURIComponent(scope)}:`,
    cursor: `haru-jlpt-kanji-resume-v1:${encodeURIComponent(scope)}`,
    stage: `haru-jlpt-kanji-stage-v1:${encodeURIComponent(scope)}`,
    lesson: `haru-jlpt-kanji-lesson-v1:${encodeURIComponent(scope)}:`,
  };
}

export function loadKanjiMarks(storage: BrowserStorage, keys: ReturnType<typeof kanjiKeys>, allowed: ReadonlySet<string>): KanjiMarks {
  const record = readKanjiMarks(storage.getItem(keys.legacy), allowed);
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(keys.prefix)) continue;
    const glyph = key.slice(keys.prefix.length);
    if (!allowed.has(glyph)) continue;
    const state = storage.getItem(key);
    if (state === 'review' || state === 'seen') record[glyph] = state;
    if (state === 'new') delete record[glyph];
  }
  return record;
}

export function writeKanjiMark(next: Mark | undefined, glyph: string, storage: BrowserStorage, keys: ReturnType<typeof kanjiKeys>, allowed: ReadonlySet<string>) {
  if (!allowed.has(glyph)) throw new Error('Unknown kanji');
  // Each mutation touches only its glyph. A clear must still override that
  // glyph's immutable v1 mark, so its key stores an explicit 'new' tombstone.
  storage.setItem(keys.prefix + glyph, next ?? 'new');
}
