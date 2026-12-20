"""Independent client-side checks of the generated vocabulary artifacts.
Run python3 verify-vocabulary.py ORIGINAL.json OUTPUT_DIR
"""
from collections import Counter
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import re
import subprocess
import unicodedata as u

def load(file):
    return json.loads(file.read_text(encoding='utf8'))

def index(cards):
    out={card['id']:card for card in cards}
    assert len(out)==len(cards)
    return out

def check(original, root):
    dataset=load(original)
    current=load(root/'jlpt-words.json')
    inactive=load(root/'archive.json')
    original=index(dataset['words'])
    active=index(current['words'])
    archived=index(inactive['words'])
    ids=load(root/'id-map.json')
    aliases=ids['aliases']
    bundle_reuses=ids['bundleReuses']
    additions=ids['splitParents']
    supplements=ids['supplements']
    slots=load(root/'legacy-batches.json')
    summary=load(root/'report.json')
    assert len(original)==8025 and len(active)==7961
    assert len(archived)==67
    assert current['source']['attribution']==dataset['source']['attribution']==inactive['source']['attribution']
    assert set(active).isdisjoint(archived) and set(active).union(archived)==set(original).union(additions)
    assert set(archived)==set(aliases).union(ids['retired'])
    assert set(archived).isdisjoint(aliases.values())
    assert len(aliases)==66 and ids['retired']==['fedc0efe30dc1912']
    assert all(original[i]==card for i,card in archived.items() if i not in bundle_reuses)
    for wid,target in bundle_reuses.items():
        assert archived[wid]['id']==original[wid]['id']
        assert archived[wid]['w']==active[target]['w']
        assert archived[wid]['order']==original[wid]['order']
    for wid,parent in additions.items():
        assert wid not in original and active[wid]['derivedFrom']==parent and not active[wid]['rows']
        assert parent in active
    rows=set()
    for old,card in original.items():
        if old in ids['retired']:
            continue
        wid=aliases.get(old,old)
        new=active[wid]
        assert set(card['rows'])<=set(new['rows'])
        assert set(card['levels'])<=set(new['levels'])
        if old not in bundle_reuses:
            assert set(card['readings'])<=set(new['readings'])
        assert set(card['answers'])<=set(new['answers'])
        if old in bundle_reuses:
            assert all(new['order'][level]==order for level,order in card['order'].items())
        elif old in aliases:
            expected=original[wid]
            assert expected['ko']==card['ko']
            if card['w']==expected['w']:
                assert card['levels']==expected['levels']
                assert card['r'] in new['readings'] and expected['r'] in new['readings']
            else:
                assert card['r']==expected['r']
                assert card['w'] in new['spellings'] and expected['w'] in new['spellings']
        else:
            assert all(new['order'][level]==order for level,order in card['order'].items())
    for wid,card in active.items():
        assert rows.isdisjoint(card['rows'])
        rows.update(card['rows'])
        assert card['r']==' · '.join(card['readings'])
        assert len(set(card['readings']))==len(card['readings'])
        assert all(re.fullmatch(r'[ぁ-ゖー]+',reading) for reading in card['readings'])
        assert card['ko'].strip() and ';' not in card['ko']
        assert re.search('[가-힣]',card['ko'])
        assert not re.search(r'[;；、,/／|｜・()（）\[\]{} ]', card['w']), wid
        if wid in ids['readingOnly']:
            continue
        forms=card.get('spellings',[card['w']])
        assert len(forms)>0 and len(set(forms))==len(forms)
        for form in forms:
            assert form
            assert not re.search('[;~〜;、()（）×\\s]',form),(wid,form)
            assert u.normalize('NFC',form)==form
        if 'testSpellings' in card:
            assert set(card['testSpellings']) <= set(forms)
        if 'spellingsByReading' in card:
            assert all(set(options) <= set(forms) for options in card['spellingsByReading'].values())
    assert rows==set(range(2,8132))-{3345}
    assert len(set((x['w'],x.get('cardReading',x['r'])) for x in active.values()))==len(active)
    assert {w['r']:w['ko'] for w in active.values() if w['w']=='紅葉'}=={
        'こうよう':'단풍, 잎이 붉게 물듦','もみじ':'단풍, 단풍나무'}
    for a,b in [('仮定','家庭'),('泣く','鳴く'),('暖かい','温かい'),('計る','測る'),('混ざる','交ざる')]:
        x,y=(next(card for card in active.values() if card['w']==w) for w in (a,b))
        assert x['id']!=y['id'] and x['ko']!=y['ko'] and x['r']==y['r']
    assert set(ids['deferred'])<=set(active)
    assert [active[i]['w'] for i in ids['deferred']]==['ああ']
    assert {active[i]['w'] for i in ids['readingOnly']}=={'×','いくら~ても'}
    assert set(slots)=={'N5','N4','N3','N2','N1'}
    counts={}
    for L,batches in slots.items():
        orig=[i for b in batches for i in b]
        assert all(len(b)==30 for b in batches[:-1]) and 1<=len(batches[-1])<=30
        assert orig==sorted([i for i,v in original.items() if L in v['levels']],key=lambda i:original[i]['order'][L])
        deduped=[]
        for batch in batches:
            members=[]
            for old in batch:
                if old in active:
                    members.append(old)
                elif old in aliases and aliases[old] not in orig:
                    members.append(aliases[old])
            assert len(members)>0 and len(set(members))==len(members)
            deduped.extend(members)
        assert all(i not in orig for i in supplements[L])
        deduped.extend(supplements[L])
        assert deduped==sorted([i for i,v in active.items() if L in v['levels']],key=lambda i:active[i]['order'][L])
        counts[L]=len(deduped)
        assert summary['stats']['levels'][L]['active']==counts[L]
        if L=='N5':
            first=[active[i]['w'] for i in deduped if i not in ids['deferred']][:3]
            assert first==['会う','青','青い']
    assert counts=={'N5':719,'N4':670,'N3':2134,'N2':1872,'N1':2686}
    assert sum(len(b) for b in slots.values())==273
    assert set(x['from'] for x in summary['merges'])==set(aliases)-set(bundle_reuses)
    assert load(root/'catalog-history.json') == {**ids,'baseline':{k:[i for b in v for i in b] for k,v in slots.items()}}
    print(f'PASS: all {len(original)} original IDs and rows intact; {len(additions)} separate cards; {len(active)} active, {len(archived)} addressable historical cards. {counts}; 273 original batches preserve their indices.')

if __name__=='__main__':
    source,out=map(Path,sys.argv[1:])
    check(source,out)
    with TemporaryDirectory() as folder:
        subprocess.run([sys.executable,str(Path(__file__).with_name('clean-vocabulary.py')),str(source),folder],check=True,stdout=subprocess.DEVNULL)
        for generated in Path(folder).glob('*.json'):
            assert generated.read_bytes()==(out/generated.name).read_bytes(),generated
        print('PASS: generator reproduced all six files byte-for-byte.')
