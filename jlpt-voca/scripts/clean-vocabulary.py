#!/usr/bin/env python3
"""Build the finite, reviewed Haru JLPT vocabulary patch. Python 3.9+, no network.
Usage: python3 clean-vocabulary.py PATH/TO/ORIGINAL.json OUTPUT_DIR
Original SHA-256 is pinned: never reuse row numbers against a different export.
"""
import argparse
from collections import Counter
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
from unicodedata import normalize

BASE = '86d8dd879b8cbbe7c1038ce3541de8fbd661f3657c7ca8cd84c67851aadea4aa'
LEVELS = {'N5': 718, 'N4': 668, 'N3': 2139, 'N2': 1905, 'N1': 2699}

# Explicit reviewed pairs only. Rows are the ID-independent original export keys.
# First = surviving spelling; second = spelling also accepted on this card.
# Same pronunciation and exactly the same source gloss are mandatory, not sufficient.
SPELLING_PAIRS = [
    (902,903), (1570,1571), (2307,2308), (2442,2441),
    (2855,2856), (2941,2940), (2945,2944), (3026,3025),
    (3083,3084), (3097,3098), (7579,3106), (3191,3192),
    (5524,3352), (3359,3360), (3502,3501), (3509,3508),
    (3613,4787), (3664,4829), (3772,3771), (6102,3899),
    (3921,3922), (3944,3943), (3952,3953), (4053,4052),
    (4064,4063), (4091,4092), (4106,4105), (4119,4118),
    (4138,4137), (4149,4148), (4190,4189), (4192,4191),
    (4201,6427), (4217,4216), (4226,4225), (4269,4268),
    (4290,4291), (6575,4368), (4378,4377), (4393,4392),
    (4473,4474), (5691,4486), (4490,4491), (4525,4526),
    (6803,5548), (7907,6276), (7117,6767),
]
# Same level, same spelling, same meaning; accept both readings in ONE question.
# Distinct senses (一日/市場/解ける/人気/辛い, etc.) are not merged.
READING_PAIRS = [
    (259,279), (1330,1331), (1417,2494), (1504,2545),
    (1535,1536), (1741,2007), (2005,2004), (2032,2033),
    (2409,2410), (2755,2756), (4971,4972), (5673,5674),
    (6138,6345), (6293,6292), (6558,6559), (7614,7629),
]

# New phrasing is deliberately scoped to glosses where the missing information
# changes the exercise. Keep original Korean answer aliases as well as the gloss.
CONTEXT = {
    7414:'아! (감탄하거나 탄식할 때)', 7256:'앗! (갑자기 놀랐을 때)',
    6342:'네… (대답이 곤란할 때 머뭇거리며)', 7504:'네, 그래요 (동의하는 대답)',
    4111:'네, 예 (부름에 답하거나 긍정할 때)', 6798:'응, 그래 (편한 사이에서)',
    1177:'시장 (수요와 공급이 만나는 거래 영역)', 4998:'시장 (물건을 사고파는 곳)',
    5236:'가정 (그렇다고 가정함)', 7583:'가정, 가족이 사는 집',
    6962:'울다 (사람이 눈물을 흘리다)', 7894:'울다 (동물이 소리를 내다)',
    2236:'풀리다 (매듭이나 끈이)', 6211:'풀리다 (문제나 의문이)',
    4926:'따뜻하다 (음식이나 마음이)', 7432:'따뜻하다 (날씨나 공기가)',
    4929:'따뜻하게 하다 (방이나 공기를)', 4930:'데우다 (음식 등을)',
    6356:'재다 (시간 등을)', 6357:'달다, 재다 (무게 등을)', 6358:'측정하다 (길이나 깊이 등을)',
    6583:'한데 섞이다 (물과 술처럼)', 6584:'뒤섞이다 (잔디밭에 잡초가 섞이듯)',
    6585:'섞여 들다 (잡음 등이)', 6586:'섞여 있다 (흰머리 등이)',
    6591:'섞다, 젓다 (물감이나 음료 등을)', 6592:'뒤섞다 (카드 등을)',
    4510:'연하다, 무르다 (흙 등이)', 6786:'부드럽다 (담요나 태도 등이)',
    1778:'만듦새, 생김새, 체격', 1779:'만듦새, 구조 (건물 등)',
    2747:'실, 방 (방 이름 뒤에 붙는 말)', 3479:'실, 방 (단어 앞에 붙는 말)',
    2785:'계속되다 (앞말의 동작이 이어짐)', 6833:'학부 (전공 이름 뒤에 붙는 말)',
    3874:'장기, 긴 기간을 나타내는 접두사',
    2719:'권 (시리즈에서 순서나 권수)', 2773:'켤레 (신발이나 양말 등)', 2787:'방울 (액체를 셀 때)',
    7507:'엔 (일본 화폐 단위)', 7555:'회, 번 (횟수)', 7556:'층 (건물의 층수)',
    7570:'개월 (기간)', 7580:'월 (달력의 몇 월)', 7655:'개 (물건을 셀 때)',
    7688:'살, 세 (나이)', 7695:'권 (책을 셀 때)', 7704:'시 (시각)',
    7708:'시간 (몇 시간 동안의 길이)', 7728:'내내, 온, 전체에 걸쳐',
    7729:'주, 주간 (기간)', 7739:'사람 (국적이나 지역을 나타낼 때)',
    7784:'대 (차량이나 기계 등을 셀 때)', 7797:'들 (여럿을 나타낼 때)',
    7822:'중 (어떤 일을 하는 동안)', 7867:'때 (어떤 일이 일어나는 시점)',
    7913:'일 (날짜나 일수)', 7918:'명 (사람 수를 셀 때)', 7924:'년 (연도나 기간)',
    7933:'잔 (음료 등을 셀 때)', 7971:'마리 (작은 동물 등을 셀 때)',
    8003:'분 (시간 단위)', 8024:'개, 자루, 병 (길쭉한 것을 셀 때)',
    8027:'장 (종이처럼 얇고 납작한 것을 셀 때)', 8035:'~전 (시간을 나타내는 말 뒤에서)',
}
SHORTER = {
    2866:'저술하다, 책을 쓰다', 2928:'사진에 찍히다, 비치다',
    2931:'유무, 있고 없음, 승낙 여부', 3123:'과정, 교육 과정',
    3217:'고토, 일본 전통 현악기', 3590:'상품, 상으로 받는 물건',
    3828:'다비, 일본식 버선', 7509:'높임을 나타내는 접두사',
}

# Inline usage examples are not part of the answer. Spellings for a suffixed
# pattern contain the literal Japanese segment(s), never the layout symbols.
HEADS = {1069:'くじ',2705:'〜一',2707:'おしまい',
         6933:'〜てしまう',7189:'〜によると',7333:'〜について'}
FUNCTIONS = {6933:'てしまう',7189:'によると',7333:'について'}
# Two independent source entries already teach the two senses of 紅葉.
# Its combined ID has no unique successor; do NOT give credit to either one.
RETIRED = [3345]
DEFERRED = [7414]   # change queue priority, not the source order or grade
READING_ONLY = [4141,6897]  # × (ばつ), いくら〜ても (infix slot)
TYPING_DISABLED = ['7feca1b5c5b03a77']  # Requires a grammatical slot, not いくらても as a contiguous answer.


# Follow-up review of the first 30 daily cards in N5 and N4 only.
BEGINNER = {
    '377c0946eda691d3': ('(사람을) 만나다', '友だちに会う: 친구를 만나다. 見る처럼 눈으로 ‘보다’와는 달라요.'),
    '311fc66b7e2de2b4': (None, '상대를 직접 가리키는 말이에요. 이름을 알면 보통 ○○さん으로 부르고, 누군지 분명하면 생략해요.'),
    '237a70e65b1475bd': (None, '다른 사람에게 자기 형·오빠를 말할 때 써요. 상대의 형·오빠를 말할 때는 보통 お兄さん이에요.'),
    '3fe7acd40cabd803': (None, '다른 사람에게 자기 누나·언니를 말할 때 써요. 상대의 누나·언니를 말할 때는 보통 お姉さん이에요.'),
    '7f288db28d63843a': (None, '방향을 공손하게 가리키거나 사람을 가리킬 때 써요.'),
    'bfda6c24553ae185': (None, 'あちら보다 편한 말이에요.'),
    'f9f04e6ac77ccceb': ('재빨리, 막힘없이, (기분이) 시원하게', 'すっと立ち上がる: 몸을 가볍게 일으키다. 気分がすっとする: 속이 시원해지다. 곧게 뻗은 모양에도 써요.'),
    '6866c4a1893c6991': ('단단히, 확실히, 제대로', 'しっかり持つ: 단단히 잡다. しっかりして！처럼 말하면 ‘정신 차려!’가 돼요.'),
    '8c99c6d0617c9299': ('살다, 살아 있다', '생명을 이어 가는 뜻이에요. 어느 곳에 산다는 뜻은 보통 住む(すむ)를 써요.'),
    'f501fd69d89d7f88': ('(물 등이) 끓다', 'お湯が沸く: 물이 끓다. 물을 끓이는 것은 沸かす(わかす)예요.'),
    '1a5db6547e946c73': ('역시, 예상대로, 아무래도', 'やっぱり는 대화에서 자주 쓰는 형태예요. やっぱり行かない: 다시 생각해도 안 갈래.'),
    '4fc8c2b863c6ae27': ('달, 개월 (기간)', '一月(ひとつき)는 한 달. 달력의 1월은 一月(いちがつ), 기간을 세는 1개월은 一か月(いっかげつ)이라고도 해요.'),
    'bafce3156a9b31d7': (None, 'ドアが開く: 문이 열리다.'),
    '912f18d92972d056': (None, 'ドアを開ける: 문을 열다.'),
    '2e43ea34a2329607': ('덥다 (날씨가)', '今日は暑い: 오늘은 날씨가 덥다.'),
    '9e1c93e06fa558d7': ('뜨겁다 (음식·물 등이)', 'お茶が熱い: 차가 뜨겁다.'),
    '35d3a0460d4d8d20': (None, '厚い本: 두꺼운 책. 暑い(덥다), 熱い(뜨겁다)와 읽기는 같아요.'),
    '334f1c4236a62dd9': (None, '電話が鳴る: 전화벨이 울리다. 鳴らす는 소리가 나게 하는 쪽이에요.'),
    '0d6cf51ab910fa87': (None, '雨が止む: 비가 그치다.'),
    '58702c5d4a8fd870': (None, '運動する: 운동하다.'),
}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def unique(items):
    return list(dict.fromkeys(items))

def sorted_level(words, level):
    return sorted((w for w in words if level in w['levels']), key=lambda w:w['order'][level])

def check(words, supplements=None):
    supplements=supplements or {}
    ids = [w['id'] for w in words]
    require(len(ids) == len(set(ids)), 'duplicate ID')
    require(len(words) == len({(w['w'],w.get('cardReading',w['r'])) for w in words}), 'identical display head/reading')
    for w in words:
        key = w['id']
        require(re.fullmatch('[a-f0-9]{16}',key), key)
        require(set(w['levels']) == set(w['order']) and set(w['levels'])<=set(LEVELS), key)
        require(all(order in w['rows'] or key in supplements.get(level, []) for level, order in w['order'].items()),key)
        require(w['r'] == ' · '.join(w['readings']), key)
        require(re.search('[가-힣]',w['ko']),key)
        require(all(w[k] for k in ['w','r','ko','levels','answers','readings','order']) and (w['rows'] or w.get('derivedFrom')),key)
        for t in [w['w'],w['ko'],w['r'],*w['answers'],*w['readings'],*w.get('spellings',[])]:
            require(t and t == normalize('NFC',t.strip()) and not re.search('[\x00-\x1f\ufffd]',t), (key,t))
        for reading in w['readings']:
            require(re.fullmatch(r'[ぁ-ゖー]+',reading), (key,reading))
        for form in w.get('spellings',[]):
            require(not re.search(r'[,;~〜、()（）\s]',form), (key,form))
    for level in LEVELS:
        ordered = sorted_level(words,level)
        require(len(set(w['order'][level] for w in ordered))==len(ordered),level)

def encode(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'))

def deck(data,words):
    meta = {k:v for k,v in data.items() if k!='words'}
    header = json.dumps(meta,ensure_ascii=False,indent=2)[:-2]
    return header+',\n  "words": [\n'+',\n'.join('    '+encode(w) for w in words)+'\n  ]\n}\n'

def build(source,output):
    raw = source.read_bytes()
    require(sha256(raw).hexdigest()==BASE, 'Wrong original file. Use the unmodified pinned Haru export.')
    data = json.loads(raw)
    baseline = data['words']
    check(baseline)
    require(len(baseline)==8025, 'unexpected source count')
    require(sorted(i for w in baseline for i in w['rows'])==list(range(2,8132)), 'row coverage')
    by_row = {w['rows'][0]:deepcopy(w) for w in baseline}
    by_id = {w['id']:w for w in baseline}
    aliases, merges, changes = {}, [], {}
    ids = lambda rows:[by_row[i]['id'] for i in rows]
    mapping = {'aliases':aliases,'retired':ids(RETIRED),'deferred':ids(DEFERRED),'readingOnly':ids(READING_ONLY)}
    require(mapping['retired']==['fedc0efe30dc1912'], 'combined sense')
    used = set()
    for kind, pairs in [('spellings',SPELLING_PAIRS),('readings',READING_PAIRS)]:
        for keep,drop in pairs:
            a,b=by_row[keep],by_row[drop]
            require({keep,drop}.isdisjoint(used) and keep!=drop,(keep,drop))
            used.update((keep,drop))
            require(a['ko']==b['ko'], (keep,drop))
            if kind=='spellings':
                require(a['r']==b['r'] and a['w']!=b['w'], (keep,drop))
                a['spellings']=[a['w'],b['w']]
            else:
                require(a['w']==b['w'] and a['r']!=b['r'] and a['levels']==b['levels'], (keep,drop))
                a['readings']=unique(a['readings']+b['readings'])
                a['r']=' · '.join(a['readings'])
                if 'note' in a or 'note' in b:
                    a['note']='같은 뜻으로 쓰이는 두 읽기를 한 카드에 모았습니다.'
            aliases[b['id']]=a['id']
            a['rows']=sorted(a['rows']+b['rows'])
            a['levels']=sorted(set(a['levels']+b['levels']),reverse=True)
            a['order']={**b['order'],**a['order']}  # preserve the surviving slot
            a['answers']=unique(a['answers']+b['answers'])
            merges.append({'kind':kind,'from':b['id'],'to':a['id'],'rows':[drop,keep],
                           'forms':a[kind],'ko':a['ko'],'levels':a['levels']})
    removed=set(aliases)|set(mapping['retired'])
    archive=[w for w in baseline if w['id'] in removed]
    clean=[]
    review_file = Path(__file__).with_name('vocabulary-review-patches.json')
    audit = json.loads(review_file.read_text(encoding='utf8')) if review_file.exists() else []
    audit_by_id = {item['id']: item for item in audit}
    require(len(audit_by_id)==len(audit), 'repeated audit card ID')
    reviewed_forms_file = Path(__file__).with_name('vocabulary-review-spellings.json')
    reviewed_forms = json.loads(reviewed_forms_file.read_text(encoding='utf8')) if reviewed_forms_file.exists() else []
    reviewed_forms_by_id = {item['id']: item for item in reviewed_forms}
    require(len(reviewed_forms)==len(reviewed_forms_by_id), 'repeated spelling audit card ID')
    # Canonical display is edited only for reviewed IDs, not by a global kanji-to-kana rule.
    preferred_rows = json.loads(Path(__file__).with_name('preferred-spellings.json').read_text(encoding='utf8'))
    preferred = {row['id']:row for row in preferred_rows}
    require(len(preferred_rows)==len(preferred), 'duplicate preferred spelling ID')
    for i,w in by_row.items():
        if w['id'] in removed:
            continue
        categories=[]
        if ';' in w['ko']:
            w['ko']=re.sub(r';\s*', ', ', w['ko'])
            categories.append('koreanSeparator')
        if i in CONTEXT or i in SHORTER:
            w['ko']=CONTEXT[i] if i in CONTEXT else SHORTER[i]
            categories.append('context' if i in CONTEXT else 'compressedGloss')
            w['answers']=unique(w['answers']+[w['ko']])
        if i in HEADS:
            w['w']=HEADS[i]
            if i==1069:
                w['note']='용례: くじをひく (제비를 뽑다)'
            categories.append('removeAnnotation')
        if i in FUNCTIONS:
            w['readings']=unique([FUNCTIONS[i],*w['readings']])
            w['r']=' · '.join(w['readings'])
            w['spellings']=w['readings'][:]
        if '、' in w['w']:
            w['w']=w['w'].replace('、','; ')
            categories.append('japaneseSeparator')
        if re.search('[~〜;]',w['w']) and i not in READING_ONLY:
            if 'spellings' not in w:
                w['spellings']=unique(s.strip().strip('~〜') for s in w['w'].split(';'))
            categories.append('answerForms')
        if w['id'] in BEGINNER:
            gloss, note = BEGINNER[w['id']]
            if gloss is not None:
                w['ko']=gloss
                w['answers']=unique(w['answers']+[gloss])
            w['note']=note
            categories.append('beginnerReview')
        item = audit_by_id.get(w['id'])
        if item is not None:
            require(w['w']==item['w'] and w['r']==item['r'] and w['ko']==item['oldKo'], ('audit drift', w['id']))
            if item.get('newKo'):
                w['ko']=item['newKo']
                w['answers']=unique(w['answers']+[w['ko']])
            if item.get('newNote'):
                w['note']=item['newNote']
            categories.append('fullReview')
        forms = reviewed_forms_by_id.get(w['id'])
        if forms is not None:
            require(w['w']==forms['w'] and w['r']==forms['r'], ('spelling audit drift',w['id']))
            w['spellings']=unique([w['w'], *w.get('spellings',[]), *forms['alsoAccept']])
            categories.append('reviewedSpellings')
        pick = preferred.get(w['id'])
        if pick is not None:
            require((w['w'], w['r'])==(pick['old'],pick['reading']), ('preferred spelling drift',w['id']))
            require(w['w']!=pick['new'] and not w.get('readingOnly'), ('invalid preferred form',w['id']))
            original_forms=w.get('spellings') or [w['w']]
            w['sourceHeadword'], w['w'] = w['w'], pick['new']
            w['spellings'] = unique([w['w'], *pick.get('alsoAccept',[]), *original_forms])
            if pick.get('note'):
                w['note']=pick['note']
            categories.append('preferredSpelling')
        if i in READING_ONLY:
            w['readingOnly']=True
            categories.append('readingOnly')
        if w['id'] in TYPING_DISABLED:
            w['typingDisabled']=True
            categories.append('flashcardOnly')

        if i in DEFERRED:
            categories.append('deferred')
        if categories:
            for k in categories:
                changes.setdefault(k,[]).append(w['id'])
        clean.append(w)
    # A review rule owns one concrete bundle. Never infer synonyms by splitting a delimiter.
    bundles = json.loads(Path(__file__).with_name('combined-headwords.json').read_text(encoding='utf8'))
    working = {w['id']:w for w in clean}
    require({w['id'] for w in clean if ';' in w['w']}=={b['id'] for b in bundles}, 'unreviewed bundled display')
    require(len(bundles)==len({b['id'] for b in bundles}), 'duplicate bundled display rule')
    supplements = {level:[] for level in LEVELS}
    additional_parents = {}
    next_order = {level:max(w['order'][level] for w in sorted_level(clean,level))+1 for level in LEVELS}
    reused_sources = {}
    archived_reuse = []
    for rule in bundles:
        original = working[rule['id']]
        require(original['w']==rule['old'], ('bundled display drift',original['id']))
        selected = working[rule.get('reuse', original['id'])]
        available_forms=original['spellings']
        require(rule['head'].strip('~〜') in available_forms or rule.get('reuse') and rule['head']==selected['w'] or original['id'] in {'9812bcb7efd359dd','408c10c3a2676e07'}, ('unreviewed head',rule['id']))
        require(rule['reading'] in original['readings'], ('unreviewed reading',rule['id']))
        ranked = unique([rule['head'].strip('~〜'), *available_forms])
        selected.update(w=rule['head'], spellings=ranked, note=rule['note'], cardReading=rule['reading'])
        if 'prompt' in rule:
            selected['studyMeaning']=rule['prompt']
        if 'accepted' in rule:
            require(set(rule['accepted'])<=set(ranked), ('unreviewed answer',rule['id']))
            selected['testSpellings']=rule['accepted']
        if 'byReading' in rule:
            require(set(rule['byReading'])<=set(original['readings']), ('unreviewed candidate reading',rule['id']))
            require(all(forms and set(forms)<=set(ranked) for forms in rule['byReading'].values()), ('unreviewed candidate form',rule['id']))
            selected['spellingsByReading']=rule['byReading']
        if 'reuse' in rule:
            for level in original['levels']:
                require(level not in selected['levels'], ('a reuse cannot shift an existing batch position',rule['id']))
                selected['levels'].append(level)
                selected['order'][level]=original['order'][level]
            selected['rows']=sorted(set(selected['rows']+original['rows']))
            selected['answers']=unique(selected['answers']+original['answers'])
            # Old saves can still address the old ID with a single headword,
            # even before progress aliasing copies the learned flag forward.
            legacy = deepcopy(selected)
            source_original = by_id[rule['id']]
            legacy.update(id=source_original['id'],levels=source_original['levels'],rows=source_original['rows'],order=source_original['order'])
            archived_reuse.append(legacy)
            reused_sources[rule['id']] = selected['id']
            aliases[rule['id']] = selected['id']
            removed.add(rule['id'])
            del working[rule['id']]
        for entry in rule.get('split',[]):
            wid = sha256(f"haru-orthography-v1:{original['id']}:{entry['w']}:{entry['r']}".encode()).hexdigest()[:16]
            require(wid not in by_id and wid not in working, ('split ID collision',wid))
            w={'id':wid,'w':entry['w'],'r':entry['r'],'readings':[entry['r']],'ko':entry['ko'],'answers':[entry['ko']],
               'levels':original['levels'][:],'rows':[],'order':{},'note':entry['note'],'derivedFrom':original['id']}
            working[wid]=w
            additional_parents[wid]=original['id']
            for level in w['levels']:
                w['order'][level]=next_order[level]; next_order[level]+=1
                supplements[level].append(wid)
        for wid in rule.get('also',[]):
            w=working[wid]
            for level in original['levels']:
                require(level not in w['levels'], ('reused word already in grade',wid,level))
                w['levels'].append(level); w['order'][level]=next_order[level]; next_order[level]+=1
                supplements[level].append(wid)
        changes.setdefault('singleHeadword',[]).append(original['id'])
    # Two distinct Japanese words were taught as one gloss in the N4 source.
    # Reuse the old N3 IDs above, keeping both the source gloss and a clear prompt.
    working['011ed410bfb7910a']['studyMeaning']='견고하다, 단단하게 지키다 (예: 방어)'
    working['42e9f9516a244696']['studyMeaning']='물체가 딱딱하다 (예: 돌)'
    working['0d1b7ba1f39da5fe']['studyMeaning']='카펫 (가타카나 외래어)'
    archive.extend(archived_reuse)
    clean=list(working.values())
    mapping['supplements']=supplements
    mapping['bundleReuses']=reused_sources
    mapping['splitParents']=additional_parents
    check(clean,supplements)
    require(all(not re.search(r'[;；、,/／|｜・()（）\[\]{} ]',w['w']) for w in clean), 'multiple visible headwords')
    require(set(audit_by_id)==set(changes.get('fullReview',[])), 'audit metadata unmatched')
    require(set(reviewed_forms_by_id)==set(changes.get('reviewedSpellings',[])), 'spelling audit metadata unmatched')
    require(set(preferred)==set(changes.get('preferredSpelling',[])), 'preferred spelling ID missing')
    live = {w['id']:w for w in clean}
    require(removed.isdisjoint(live) and set(live)|removed==set(by_id)|set(additional_parents), 'partial ID coverage')
    require(set(aliases.values())<=set(live) and not set(aliases)&set(mapping['retired']), 'invalid alias')
    require(sorted(i for w in clean for i in w['rows'])==[i for i in range(2,8132) if i not in RETIRED], 'source rows')
    for w in baseline:
        if w['id'] in mapping['retired']:
            continue
        dest=live[aliases.get(w['id'],w['id'])]
        require(set(w['levels'])<=set(dest['levels']),w['id'])
        if w['id'] not in reused_sources:
            require(set(w['readings'])<=set(dest['readings']),w['id'])
        require(set(w['answers'])<=set(dest['answers']),w['id'])
        if w['id'] in live:
            require(all(dest['order'][l]==n for l,n in w['order'].items()),w['id'])
    require({w['r'] for w in clean if w['w']=='紅葉'}=={'こうよう','もみじ'},'lost independent sense')
    for key in ['writing','reading']:
        target='w' if key=='writing' else 'r'
        for i in [5236,7583,6962,7894,6211,2236,1177,4998,6356,6358,6583,6584]:
            require(live[by_row[i]['id']][target]==by_id[by_row[i]['id']][target], i)
    batches, counts = {}, {}
    for level, n in LEVELS.items():
        old=[w['id'] for w in sorted_level(baseline,level)]
        require(len(old)==n, level)
        new=[w['id'] for w in sorted_level(clean,level)]
        batches[level]=[old[j:j+30] for j in range(0,n,30)]
        # Do not move a survivor to an earlier set if its alias also occurred
        # in this grade. A cross-grade alias replaces its source slot in situ.
        def migrate(id):
            if id in mapping['retired']:
                return []
            if id in aliases and level in by_id[aliases[id]]['levels']:
                return []
            return [aliases.get(id,id)]
        migrated=[[c for old_id in batch for c in migrate(old_id)] for batch in batches[level]]
        require([c for batch in migrated for c in batch]+supplements[level]==new, 'batch identity '+level)
        counts[level]={'before':n,'active':len(new),'reduction':n-len(new),
                       'supplementalCards':len(supplements[level]), 'legacyBatches':len(migrated),'shortenedBatches':{
                           str(idx+1):len(batch) for idx,batch in enumerate(migrated)
                           if len(batch)<len(batches[level][idx])}}
    stats = {
        'baselineSha256':BASE,'total':len(baseline),'active':len(clean),
        'aliases':len(aliases),'combinedRetired':len(mapping['retired']),
        'spellingMerges':len(SPELLING_PAIRS),'readingMerges':len(READING_PAIRS),
        'crossLevelAliases':sum(len(v['levels'])>1 for v in merges),
        'oldRows':8130, 'oldLevelMemberships':sum(LEVELS.values()),
        'levels':counts, 'oldExactHeadReadingDuplicates':0,
        'optionalSpellings':sum('spellings' in v for v in clean),
        'changes':{k:len(v) for k,v in changes.items()}}
    report={'stats':stats,'merges':merges,'affectedIds':changes,
            'retired':{by_row[3345]['id']:{'reason':'combined senses already taught separately',
                                            'preserved':ids([3344,4484])}}}
    output.mkdir(parents=True,exist_ok=True)
    require(source.resolve()!=(output/'jlpt-words.json').resolve(),'Do not overwrite original')
    copy=deepcopy(data)
    copy['source']['curationNote']='Curated for personal study: reviewed variants combined, source IDs and levels preserved via alias/archive records, Korean glosses clarified, answer forms separated from display notation. This is not an official JLPT list or a full expert translation review.'
    (output/'jlpt-words.json').write_text(deck(copy,clean),encoding='utf-8')
    (output/'archive.json').write_text(deck(data,archive),encoding='utf-8')
    for name, contents in [('legacy-batches',batches),('id-map',mapping),('report',report),('catalog-history',{**mapping,'baseline':{k:[i for b in v for i in b] for k,v in batches.items()}})]:
        text=encode(contents) if name in {'legacy-batches','catalog-history'} else json.dumps(contents,ensure_ascii=False,indent=2)
        (output/(name+'.json')).write_text(text+'\n',encoding='utf-8')
    print(json.dumps(stats,ensure_ascii=False,indent=2))

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source',type=Path)
    cli.add_argument('output',type=Path)
    options=cli.parse_args()
    build(options.source,options.output)
