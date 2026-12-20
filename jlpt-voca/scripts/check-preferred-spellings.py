"""Offline independent audit. No network access; never modify the deck.
python scripts/check-preferred-spellings.py [--bccwj BCCWJ_WritingFormTable.xlsx] [--jmdict JMdict_e.gz]
Default uses only Python's standard library. Optional sources need openpyxl / lxml respectively.
"""
import argparse
from collections import Counter, defaultdict
import gzip
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
load = lambda path: json.loads(path.read_text(encoding="utf-8"))
rows = load(ROOT / "scripts/preferred-spellings.json")
words = load(ROOT / "jlpt-words.json")["words"]
by_id = {w["id"]: w for w in words}
kata = lambda text: "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in text)


def check_catalog():
    assert len(words) == len(by_id) and len({r["id"] for r in rows}) == len(rows)
    assert {r["id"] for r in rows} == {w["id"] for w in words if "sourceHeadword" in w}
    for r in rows:
        w = by_id[r["id"]]
        assert (w["w"], w["sourceHeadword"], w["r"]) == (r["new"], r["old"], r["reading"])
        assert set((r["new"], *r["old"].split("; "), *r.get("alsoAccept", []))) <= set(w["spellings"]), r["id"]
        if r["basis"] == "corpus":
            f = r["bccwj"]
            assert f["new"] >= 30 and f["new"] >= 2 * max(1, f["old"]), r
    levels = Counter(level for r in rows for level in by_id[r["id"]]["levels"])
    print(f"{len(words)} active records; {len(rows)} canonical edits; level memberships {dict(levels)}")


def check_corpus(path):
    import openpyxl
    by_reading = defaultdict(list)
    for w in words:
        for reading in w["readings"]:
            by_reading[kata(reading)].append(w)
    tested, matched, candidate = set(), set(), set()
    targets = defaultdict(list)
    for r in rows:
        if f := r.get("bccwj"):
            targets[(str(f["id"]), f["pos"], f["lemma"])].append(r)
    for reading, lemma, pos, _, _, uid, total, _, raw in openpyxl.load_workbook(path, read_only=True, data_only=True).active.values:
        if reading not in by_reading or "固有名詞" in pos:
            continue
        forms = {s: int(n) for s, n in re.findall(r"([^\s()/,，、]+)\(([0-9]+)\)", str(raw))}
        for w in by_reading[reading]:
            old = w.get("sourceHeadword", w["w"])
            if old != lemma and old not in forms:
                continue
            matched.add(w["id"])
            # Discovery only: an editor must still exclude auxiliaries, ambiguous
            # senses, name readings and inflected forms before promoting a surface.
            if any(n >= 30 and n >= 2 * max(1, forms.get(old, 0)) for s,n in forms.items() if s != old):
                candidate.add(w["id"])
        for r in targets.get((str(uid), pos, lemma), []):
            if reading != kata(r["reading"]):
                continue
            f = r["bccwj"]
            if (total, forms.get(r["old"],0), forms.get(r["new"],0)) == (f["total"],f["old"],f["new"]):
                tested.add(r["id"])
    expected = {r["id"] for r in rows if r.get("bccwj")}
    assert tested == expected, expected - tested
    print(f"Non-name corpus matches {len(matched)}/{len(words)}; broad candidate flags {len(candidate)} (not an approval); verified {len(tested)} cited frequency rows.")


def check_dictionary(path):
    from lxml import etree
    targets = defaultdict(list)
    for r in rows:
        for seq in r.get("jmdict",[]):
            targets[seq].append(r)
    found = set()
    with gzip.open(path) as stream:
        for _, entry in etree.iterparse(stream, events=("end",), tag="entry", load_dtd=True, resolve_entities=True, no_network=True):
            seq = entry.findtext("ent_seq")
            for r in targets.get(seq,[]):
                k,rk = r["old"], r["reading"]
                assert any(e.findtext("keb")==k for e in entry.findall("k_ele"))
                assert any(e.findtext("reb")==rk and (not e.findall("re_restr") or k in [x.text for x in e.findall("re_restr")]) for e in entry.findall("r_ele"))
                if r["basis"]=="dict-uk":
                    selected=[s for s in entry.findall("sense") if (not s.findall("stagk") or k in [x.text for x in s.findall("stagk")]) and (not s.findall("stagr") or rk in [x.text for x in s.findall("stagr")])]
                    assert selected and all('word usually written using kana alone' in [x.text for x in s.findall("misc")] for s in selected),r["id"]
                found.add((seq,r["id"]))
            entry.clear()
            while entry.getprevious() is not None:
                del entry.getparent()[0]
    assert found == {(seq,r["id"]) for seq in targets for r in targets[seq]}
    print(f"Verified {len(found)} cited JMdict entry links, including all explicit usually-kana decisions.")


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bccwj",type=Path);p.add_argument("--jmdict",type=Path); args=p.parse_args()
    check_catalog()
    if args.bccwj:check_corpus(args.bccwj)
    if args.jmdict:check_dictionary(args.jmdict)
