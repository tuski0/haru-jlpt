"""Extract only the character identifiers and on/kun readings from the official index."""
import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re


class ReadingIndex(HTMLParser):
    """Read the first two data cells of the Agency for Cultural Affairs index."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_index = False
        self.row = None
        self.in_cell = False
        self.rows = []

    def handle_starttag(self, tag, attrs):
        if tag == 'table' and dict(attrs).get('id') == 'urlist':
            self.in_index = True
        elif self.in_index:
            if tag == 'tr':
                self.row = []
            elif tag == 'td' and self.row is not None:
                self.row.append('')
                self.in_cell = True
            elif tag == 'br' and self.in_cell and len(self.row) == 2:
                self.row[-1] += '\n'

    def handle_endtag(self, tag):
        if not self.in_index:
            return
        if tag == 'td':
            self.in_cell = False
        elif tag == 'tr':
            if self.row:
                self.rows.append(tuple(self.row))
            self.row = None
        elif tag == 'table':
            self.in_index = False

    def handle_data(self, data):
        if self.in_cell and len(self.row) <= 2:
            self.row[-1] += data


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('index', type=Path, help='Locally saved source HTML (Shift_JIS)')
    args.add_argument('--check', action='store_true', help='Validate the existing output without writing')
    options = args.parse_args()
    raw = options.index.read_bytes()
    reader = ReadingIndex()
    reader.feed(raw.decode('cp932'))
    reader.close()

    app = Path(__file__).resolve().parents[1]
    chars = json.loads((app / 'lib/joyo-characters.json').read_text(encoding='utf-8'))
    result = {}
    counts = Counter()
    for row in reader.rows:
        if len(row) != 4:
            raise ValueError(f'unexpected columns in official index: {row}')
        # The first code point is the modern headword; old forms follow in parentheses.
        glyph, listed = row[0].strip()[:1], row[1].splitlines()
        if glyph in result:
            raise ValueError(f'duplicate headword: {glyph}')
        entry = {}
        for name in map(str.strip, listed):
            if not name:
                continue
            if re.fullmatch(r'[ァ-ヺヽヾー]+', name):
                key = 'on'
            elif re.fullmatch(r'[ぁ-ゖゝゞー]+', name):
                key = 'kun'
            else:
                raise ValueError(f'unexpected reading for {glyph}: {name!r}')
            readings = entry.setdefault(key, [])
            if name in readings:
                raise ValueError(f'duplicate reading for {glyph}: {name!r}')
            readings.append(name)
            counts[key] += 1
        if not entry:
            raise ValueError(f'no reading for {glyph}')
        result[glyph] = entry

    if list(result) != chars or len(chars) != 2136 or counts != {'on': 2352, 'kun': 2036}:
        raise ValueError(f'index does not match the Cabinet list: {len(result)} glyphs; counts {counts}')
    output = app / 'public/joyo-official-readings.json'
    data = (json.dumps(result, ensure_ascii=False, separators=(',', ':'))+'\n').encode('utf-8')
    if options.check:
        if output.read_bytes() != data:
            raise SystemExit(f'{output.name} differs from the official index')
    else:
        output.write_bytes(data)
    print(f'{len(result)} glyphs in official order; {counts["on"]} on and {counts["kun"]} kun readings.')
    print(f'Source SHA-256: {hashlib.sha256(raw).hexdigest()}')


if __name__ == '__main__':
    main()
