"""Extract ordered SVG paths and stroke-label positions from a pinned KanjiVG checkout.

Upstream: https://github.com/KanjiVG/kanjivg/tree/d95a97627fd9fe5b2c8d06ca81e38149609c0c1e
KanjiVG (c) Ulrich Apel and contributors, CC BY-SA 3.0.
Usage: python3 scripts/export-strokes.py /path/to/kanjivg/kanji
"""
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

root = pathlib.Path(__file__).resolve().parents[1]
source = pathlib.Path(sys.argv[1])
vocabulary = json.loads((root / 'public/jlpt-kanji.json').read_text(encoding='utf-8'))
joyo = json.loads((root / 'lib/joyo-characters.json').read_text(encoding='utf-8'))
keys = dict.fromkeys([*vocabulary, *joyo])
ns = '{http://www.w3.org/2000/svg}'
result = {}
for glyph in keys:
    code = f'{ord(glyph):05x}'
    path = source / f'{code}.svg'
    if not path.exists():
        continue
    svg = ET.parse(path).getroot()
    groups = {g.get('id'):g for g in svg.findall(ns+'g')}
    strokes = groups[f'kvg:StrokePaths_{code}']
    labels = groups[f'kvg:StrokeNumbers_{code}']
    numbered = {}
    for stroke in strokes.iter(ns+'path'):
        i = int(stroke.attrib['id'].rsplit('-s', 1)[-1])
        d = stroke.attrib['d']
        if not re.fullmatch(r'[MmZzLlHhVvCcSsQqTtAa0-9.,eE+\-\s]+', d) or i in numbered:
            raise ValueError(f'invalid path or duplicate stroke: {glyph} {i}')
        numbered[i] = d
    numbers = {}
    for t in labels.iter(ns+'text'):
        transformation = [float(x) for x in re.findall(r'-?(?:\d+(?:\.\d*)?|\.\d+)', t.attrib['transform'])]
        if len(transformation) != 6 or not (t.text or '').strip().isdigit():
            raise ValueError(f'invalid label: {glyph}')
        i = int(t.text)
        if i in numbers:
            raise ValueError(f'duplicate label: {glyph} {i}')
        numbers[i] = transformation[-2:]
    order = list(range(1, len(numbered)+1))
    if sorted(numbered) != order or sorted(numbers) != order:
        raise ValueError(f'non-matching stroke and label order: {glyph}')
    result[glyph] = {'paths':[numbered[i] for i in order], 'labels':[numbers[i] for i in order]}

if missing := set(joyo).difference(result):
    raise ValueError(f'Missing Jōyō stroke order: {sorted(missing)}')
(root/'public/jlpt-kanji-strokes.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n', encoding='utf-8')
print(f'Exported {len(result)}/{len(keys)} numbered stroke diagrams.')
