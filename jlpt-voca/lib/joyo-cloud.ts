import type { SupabaseClient } from '@supabase/supabase-js';
import type { Mark } from './joyo.ts';

export type KanjiCursor = { stage: number; page: number; glyph: string };
export type KanjiChange = { glyph: string; mark: Mark | 'new' } | { stage: number } | { cursor: KanjiCursor };
export const pendingPrefix = (account: string) => 'haru-jlpt-kanji-pending-v1:' + encodeURIComponent(account) + ':';

type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'>;
const isChange = (value: unknown, allowed: ReadonlySet<string>): value is KanjiChange => {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if ('glyph' in v) return typeof v.glyph === 'string' && allowed.has(v.glyph) && ['seen','new','review'].includes(String(v.mark));
  if ('stage' in v) return Number.isInteger(v.stage) && Number(v.stage) >= 0 && Number(v.stage) <= 6;
  const c = v.cursor as Partial<KanjiCursor> | undefined;
  return !!c && Number.isInteger(c.stage) && c.stage! >= 0 && c.stage! <= 6 && Number.isInteger(c.page) && c.page! >= 0 && typeof c.glyph === 'string' && allowed.has(c.glyph);
};

// A durable outbox per glyph / position field: independent tabs and offline
// edits never send or replace an entire account's record. The UUID protects
// even a change-away-and-back during an in-flight request.
export function enqueueKanji(storage: Local, account: string, change: KanjiChange) {
  const field = 'glyph' in change ? 'mark:' + change.glyph : 'stage' in change ? 'stage' : 'cursor';
  storage.setItem(pendingPrefix(account) + field, JSON.stringify({ id: crypto.randomUUID(), change }));
}

export function pendingKanji(storage: Local, account: string, allowed: ReadonlySet<string>) {
  const prefix = pendingPrefix(account);
  const items: { key: string; raw: string; change: KanjiChange }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    try {
      const { change } = JSON.parse(raw);
      if (isChange(change, allowed)) items.push({ key, raw, change });
    } catch { /* An unreadable item cannot authorize a write. */ }
  }
  return items;
}

export async function flushKanji(storage: Local, account: string, allowed: ReadonlySet<string>, send: (item: KanjiChange) => Promise<void>) {
  for (const item of pendingKanji(storage, account, allowed)) {
    if (storage.getItem(item.key) !== item.raw) continue;
    await send(item.change);
    if (storage.getItem(item.key) === item.raw) storage.removeItem(item.key);
  }
}

export async function saveCloudChange(client: SupabaseClient, user: string, change: KanjiChange) {
  const result = 'glyph' in change
    ? await client.from('kanji_progress').upsert({ user_id: user, ...change }, { onConflict: 'user_id,glyph' })
    // Only the changed column participates in ON CONFLICT DO UPDATE.
    : await client.from('kanji_position').upsert({ user_id: user, ...change }, { onConflict: 'user_id', defaultToNull: false });
  if (result.error) throw result.error;
}

export async function readCloudKanji(client: SupabaseClient, user: string, allowed: ReadonlySet<string>) {
  const marks: Record<string, Mark | 'new'> = {};
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('kanji_progress').select('glyph,mark').eq('user_id', user)
      .order('glyph').range(offset, offset + pageSize - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      if (allowed.has(row.glyph) && ['seen','review','new'].includes(row.mark)) marks[row.glyph] = row.mark;
    }
    if (!data || data.length < pageSize) break;
  }
  const { data: position, error } = await client.from('kanji_position').select('stage,cursor').eq('user_id', user).maybeSingle();
  if (error) throw error;
  return { marks, position };
}
