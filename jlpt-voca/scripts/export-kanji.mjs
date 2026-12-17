// Export the legacy app's KANJIDIC2 snapshot without executing any legacy JavaScript.
import { readFileSync, writeFileSync } from 'node:fs';

const legacy = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const dictText = legacy.match(/window\.JLPT_KANJI=(\{[^\r\n]*\});\s*<\/script>/u)?.[1];
if (!dictText) throw new Error('Legacy KANJIDIC2 snapshot not found');
const dictionary = JSON.parse(dictText);
const { words } = JSON.parse(readFileSync(new URL('../jlpt-words.json', import.meta.url), 'utf8'));
const characters = [...new Set(words.flatMap(({ w }) => [...w].filter(c => c !== "々" && /\p{Script=Han}/u.test(c))))].sort();
const entries = characters.filter(c => Object.hasOwn(dictionary, c)).map(c => [c, dictionary[c]]);
if (!entries.length) throw new Error('No vocabulary kanji found');
const output = new URL('../public/jlpt-kanji.json', import.meta.url);
writeFileSync(output, JSON.stringify(Object.fromEntries(entries)) + '\n', 'utf8');
console.log(`Exported ${entries.length}/${characters.length} vocabulary kanji from the bundled legacy dictionary.`);
