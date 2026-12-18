import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { KanjiReadings } from '../lib/joyo.ts';

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const characters: string[] = json('../lib/joyo-characters.json');
const officialReadings: KanjiReadings = json('../public/joyo-official-readings.json');

test('all 2,136 official heads retain the original 2,352 on and 2,036 kun readings', () => {
  assert.equal(characters.length, 2_136);
  assert.deepEqual(Object.keys(officialReadings), characters);
  const counts = { on: 0, kun: 0 };
  for (const [glyph, entry] of Object.entries(officialReadings)) {
    assert.ok(entry.on?.length || entry.kun?.length, glyph);
    assert.ok(Object.keys(entry).every(key => key === 'on' || key === 'kun'), glyph);
    for (const key of ['on', 'kun'] as const) {
      const values = entry[key] ?? [];
      const kana = key === 'on' ? /^[ァ-ヺヽヾー]+$/u : /^[ぁ-ゖゝゞー]+$/u;
      assert.ok(values.every(value => kana.test(value)), glyph);
      assert.equal(values.length, new Set(values).size, glyph);
      counts[key] += values.length;
    }
  }
  assert.deepEqual(counts, { on: 2_352, kun: 2_036 });
});

test('the official list supplies the nine readings missing or filed under the wrong type in the dictionary alone', () => {
  const corrections = [
    ['塞', 'kun', 'ふさがる'],
    ['羨', 'kun', 'うらやましい'],
    ['曽', 'on', 'ゾ'],
    ['速', 'kun', 'はやまる'],
    ['中', 'on', 'ジュウ'],
    ['丼', 'kun', 'どん'],
    ['務', 'kun', 'つとまる'],
    ['踊', 'kun', 'おどり'],
    ['絡', 'kun', 'からめる'],
  ] as const;
  for (const [glyph, type, reading] of corrections) {
    assert.ok(officialReadings[glyph][type]?.includes(reading), `${glyph}: ${reading}`);
  }
  assert.deepEqual(officialReadings['丼'], { kun: ['どんぶり', 'どん'] });
  assert.deepEqual(officialReadings['𠮟'], { on: ['シツ'], kun: ['しかる'] });
  assert.equal(officialReadings['叱'], undefined);
});
