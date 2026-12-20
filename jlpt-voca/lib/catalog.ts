import type { DailyProgress } from './daily.ts';
import type { Level, Word } from './vocabulary.ts';

export type CatalogMap = {
  aliases: Record<string, string>;
  retired: string[];
  deferred: string[];
  readingOnly?: string[];
  baseline: Record<Level, string[]>;
  supplements?: Record<Level, string[]>;
  splitParents?: Record<string, string>;
};

const size = 30;

export function catalogDailyWords(levelWords: Word[], deferred: readonly string[], splitParents?: Readonly<Record<string, string>>): Word[] {
  const byParent = new Map<string, Word[]>();
  const placed = new Set<string>();
  for (const word of levelWords) {
    const parent = splitParents?.[word.id];
    if (!parent || !levelWords.some(item => item.id === parent)) continue;
    const siblings = byParent.get(parent) ?? [];
    siblings.push(word);
    byParent.set(parent, siblings);
    placed.add(word.id);
  }
  // Daily schedules store explicit IDs, so only a future schedule sees this
  // new order. Keep the positional 30-card batches separately unchanged.
  const ordered = placed.size ? levelWords.filter(word => !placed.has(word.id))
    .flatMap(word => [word, ...(byParent.get(word.id) ?? [])]) : levelWords;
  const later = new Set(deferred);
  if (!ordered.some(word => later.has(word.id))) return ordered;
  // Move starter interjections behind the first 30 concrete cards, not out of the course.
  const pinned = ordered.filter(word => !later.has(word.id));
  const postponed = ordered.filter(word => later.has(word.id));
  return [...pinned.slice(0, size), ...postponed, ...pinned.slice(size)];
}

export function catalogBatchIds(map: CatalogMap, level: Level, batch: number, available: ReadonlySet<string>, legacy = false): string[] {
  if (!Number.isInteger(batch) || batch < 0) return [];
  const base = map.baseline[level];
  if (legacy) return base.slice(batch * size, (batch + 1) * size);
  // Append new senses after the original index-based batches. Putting them
  // inside an old batch would move the cursor of a learner who has it open.
  const extraOffset = batch - Math.ceil(base.length / size);
  if (extraOffset >= 0) {
    return (map.supplements?.[level] ?? []).filter(id => available.has(id))
      .slice(extraOffset * size, (extraOffset + 1) * size);
  }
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
