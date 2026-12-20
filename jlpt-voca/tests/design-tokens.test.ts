import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../app/', import.meta.url);
const css = readdirSync(root).filter(name => name.endsWith('.css'));
test('structural whitespace is 8, 16 or 24; no decorative section borders return', () => {
  for (const name of css) {
    const text = readFileSync(new URL(name, root),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
    for (const declaration of text.matchAll(/(?:^|[;{])\s*((?:margin|padding)(?:-[\w-]+)?|(?:row-|column-)?gap)\s*:\s*([^;{}]+)/gm)) {
      const [, property,value] = declaration;
      const rest = value.replace(/env\(safe-area-inset-(?:bottom|top|left|right)\)/g,'')
        .replace(/var\(--(?:s(?:8|16|24)|reserve-(?:native-answer|native-preview|native-candidates|floating-nav))\)/g,'')
        .replace(/\b(?:auto|calc|max|0)\b|[+(),\s]/g,'');
      assert.equal(rest,'',name + ': '+property+': '+value);
    }
    assert.doesNotMatch(text,/(?:^|[;{])\s*border(?:-top|-bottom|-left|-right|-block|-inline)?\s*:\s*[1-9][\d.]*px\s+(?:solid|dotted|dashed|double)/m,name);
  }
});
