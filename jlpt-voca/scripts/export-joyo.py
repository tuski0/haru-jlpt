"""Rebuild the 2,136-character list and its separately licensed readings.

Set membership and order: Agency for Cultural Affairs, Cabinet Notification No. 2
of 2010 (main table, PDF pages 11–161 only). This uses the individual
characters, not example words, readings, images, or old variant glyphs.
Readings: EDRDG's KANJIDIC2 (CC BY-SA 4.0), Japanese on/kun fields only.
See public/jlpt-kanji-sources.txt for exact source links and commands.
"""
import gzip
import hashlib
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

from pypdf import PdfReader

root = pathlib.Path(__file__).resolve().parents[1]
pdf, dictionary = map(pathlib.Path, sys.argv[1:])
if hashlib.sha256(pdf.read_bytes()).hexdigest() != 'd9f28aeb4ce8250dbde07de20ac66cca71805ba09d94e4942c752dffa84d8d42':
    raise SystemExit('Unexpected Cabinet Notification PDF version')
pattern = re.compile(r'^[ \t\u3000]*([\u3400-\u9fff\U00020000-\U0002ffff])(?=[ \t]*\t)')
after = {'弁': {'瓣', '辯'}}
characters = []
for number, page in enumerate(PdfReader(pdf).pages[10:161], 11):
    for line in page.extract_text().split('\n'):
        match = pattern.match(line)
        if not match:
            continue
        char = match[1]
        # On p.139, text extraction gives 弁's historic forms their own
        # lines; these are typography notes, not numbered entries.
        if number == 139 and characters[-1] in after and char in after[characters[-1]]:
            continue
        characters.append(char)

with gzip.open(dictionary, 'rb') as reader:
    xml = ET.parse(reader).getroot()
records = {item.findtext('literal'): item for item in xml.findall('character')}
classified = {char for char, item in records.items() if item.findtext('misc/grade') in {'1', '2', '3', '4', '5', '6', '8'}}
official = set(characters)
if len(characters) != 2136 or len(official) != 2136 or classified != official:
    raise SystemExit(f'Expected 2,136 unique entries; PDF-only {official-classified}, dictionary-only {classified-official}')

index = {}
for char in characters:
    reading_groups = records[char].findall('reading_meaning/rmgroup/reading')
    entry = {}
    for name in ('on', 'kun'):
        values = list(dict.fromkeys(r.text.strip() for r in reading_groups if r.get('r_type') == 'ja_'+name and r.text and r.text.strip()))
        if values:
            entry[name] = values
    if not entry:
        raise SystemExit(f'No Japanese reading data for {char}')
    index[char] = entry

def export(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')

export(root / 'lib/joyo-characters.json', characters)
export(root / 'public/joyo-readings.json', index)
print(f'{len(characters)} characters match both sources; KANJIDIC2 {xml.findtext("header/date_of_creation")}; Japanese readings for every entry.')
