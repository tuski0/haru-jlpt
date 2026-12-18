import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const glyphs: string[] = json('../lib/joyo-characters.json');
const korean = json('../public/joyo-ko.json');
test('Korean hun and eum cover the exact official Jōyō roster without invented empty entries', () => {
  assert.equal(Object.keys(korean).length, 2136);
  assert.deepEqual(new Set(Object.keys(korean)), new Set(glyphs));
  for (const char of glyphs) {
    assert.match(korean[char].hun, /[가-힣]/u);
    assert.match(korean[char].eum, /^[가-힣]+$/u);
    assert.ok(korean[char].source);
    if (korean[char].sourceChar) assert.equal([...korean[char].sourceChar].length, 1);
  }
  assert.deepEqual([korean.水.hun, korean.水.eum], ['물','수']);
  assert.deepEqual([korean.学.hun, korean.学.eum, korean.学.sourceChar], ['배울','학','學']);
  assert.deepEqual([korean['𠮟'].hun, korean['𠮟'].eum, korean['𠮟'].sourceChar], ['꾸짖을','질','叱']);
  assert.equal(korean.枠.usage, 'japanese-reference');
});
