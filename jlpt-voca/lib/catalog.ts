import type { DailyProgress } from './daily.ts';
import type { Level, Word } from './vocabulary.ts';

export type CatalogMap = {
  aliases: Record<string, string>;
  retired: string[];
  deferred: string[];
  readingOnly?: string[];
  baseline: Record<Level, string[]>;
};

const size = 30;

export function catalogDailyWords(levelWords: Word[], deferred: readonly string[]): Word[] {
  const later = new Set(deferred);
  if (!levelWords.some(word => later.has(word.id))) return levelWords;
  // Move starter interjections behind the first 30 concrete cards, not out of the course.
  const pinned = levelWords.filter(word => !later.has(word.id));
  const postponed = levelWords.filter(word => later.has(word.id));
  return [...pinned.slice(0, size), ...postponed, ...pinned.slice(size)];
}

export function catalogBatchIds(map: CatalogMap, level: Level, batch: number, available: ReadonlySet<string>, legacy = false): string[] {
  if (!Number.isInteger(batch) || batch < 0) return [];
  const base = map.baseline[level];
  if (legacy) return base.slice(batch * size, (batch + 1) * size);
  const originalSlots = new Set(base);
  const seen = new Set<string>();
  const deferred = new Set(map.deferred);
  const group: string[] = [];
  for (let i = 0; i < Math.min((batch + 1) * size, base.length); i++) {
    const original = base[i];
    const canonical = map.aliases[original] ?? original;
    if (original !== canonical && originalSlots.has(canonical)) continue;
    if (!available.has(canonical) || seen.has(canonical)) continue;
    seen.add(canonical);
    if (i >= batch * size) group.push(canonical);
  }
  return [...group.filter(id => !deferred.has(id)), ...group.filter(id => deferred.has(id))];
}

/** Keep original historical keys; add canonical keys so a cleaned duplicate isn't assigned again. */
export function carryCatalogAliases(progress: DailyProgress, aliases: Readonly<Record<string, string>>): DailyProgress {
  const learned = { ...progress.learned };
  const difficult = { ...progress.difficult };
  const cards = progress.daily ? { ...progress.daily.cards } : undefined;
  let changed = false;
  for (const [from, to] of Object.entries(aliases)) {
    if (learned[from] && !Object.hasOwn(learned, to)) { learned[to] = true; changed = true; }
    if (difficult[from] && !Object.hasOwn(difficult, to) && !progress.learned[to] && !cards?.[to]) {
      difficult[to] = true;
      changed = true;
    }
    if (cards?.[from] && !cards[to]) { cards[to] = cards[from]; changed = true; }
  }
  return changed ? {
    ...progress, learned, difficult,
    ...(progress.daily && cards ? { daily: { ...progress.daily, cards } } : {}),
  } : progress;
}
