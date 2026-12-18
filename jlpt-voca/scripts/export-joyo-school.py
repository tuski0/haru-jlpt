"""Generate per-grade groups from MEXT's old HTML and official 2017 amendment.

Inputs: published 2008 grade tables and the grade-specific changes specified
in the commentary to MEXT's 2017 Elementary School Curriculum Guidelines
(Japanese language, PDF page 22). Only code points and grade assignments from
the public standards are extracted; no examples, typography or prose.
The course order inside each grade is Haru's, not an official study sequence.
"""
import json
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parents[1]
old = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
table = old.split('別表　学年別漢字配当表</h2>', 1)[1].split('</table>', 1)[0]
grades = [re.findall(r'[\u3400-\u9fff]', cell.split('（')[0])
          for cell in re.findall(r'<td[^>]*>(.*?)</td>', table, re.S)]
assert [len(group) for group in grades] == [80, 160, 200, 200, 185, 181]
old_set = set(''.join(''.join(group) for group in grades))
assert len(old_set) == 1006

def move(chars, a, b):
    for char in chars:
        grades[a - 1].remove(char)
        grades[b - 1].append(char)

# Contemporary country/prefecture names brought into the elementary curriculum.
added = '茨媛岡潟岐熊香佐埼崎滋鹿縄井沖栃奈梨阪阜'
assert not old_set.intersection(added)
grades[3].extend(added)
move('賀群徳富', 5, 4)
move('城', 6, 4)
move('囲紀喜救型航告殺士史象賞貯停堂得毒費粉脈歴', 4, 5)
move('胃腸', 4, 6)
move('恩券承舌銭退敵俵預', 5, 6)

# Haru's starter themes: numbers, then day/week and everyday surroundings.
starter = '一二三四五六七八九十日月火水木金土年夕早雨空天山川田森林草花石竹虫犬貝玉'
starter = ''.join(c for c in starter if c in grades[0])  
grades[0] = [*starter, *(char for char in grades[0] if char not in starter)]
official = set(json.loads((root / 'lib/joyo-characters.json').read_text(encoding='utf-8')))
flat = [c for group in grades for c in group]
assert [len(group) for group in grades] == [80, 160, 200, 202, 193, 191]
assert len(flat) == len(set(flat)) == 1026 and set(flat) <= official
(root / 'lib/joyo-school-grades.json').write_text(json.dumps(
    {i: ''.join(group) for i, group in enumerate(grades, 1)}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('Verified 1,026 distinct school kanji in six MEXT grades; remaining Jōyō:', len(official) - len(flat))
