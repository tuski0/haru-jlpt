from pathlib import Path
import collections as c,gzip,hashlib,json,re,sys,unicodedata as u,zipfile,xml.etree.ElementTree as ET
from pypdf import PdfReader
from supplemental import *
folder=Path(sys.argv[1])
assert len(sys.argv)==7,'export.py source_dir joyo-characters.json official.pdf kanjidic2.xml.gz jlpt-kanji.json output.json'
chars_file,pdf_file,k2_file,app_file,out=map(Path,sys.argv[2:])
chars=json.loads(chars_file.read_text())
app=json.loads(app_file.read_text())
assert len(chars)==len(set(chars))==2136 and '𠮟' in chars and '叱' not in chars
def check(path,sh):
 assert hashlib.sha256(path.read_bytes()).hexdigest()==sh,f'unexpected source file: {path}'
check(folder/'hanja.txt','b1004034589f1357daaea3534a6136f6b5ef825afa8779886b20f0b7908bbe3b')
check(folder/'Unihan.zip','4c93ea9c1f636451729a840978f1667a53886af37ba854fdcce109721c63d43e')
check(pdf_file,'d9f28aeb4ce8250dbde07de20ac66cca71805ba09d94e4942c752dffa84d8d42')
check(k2_file,'113a480a43884df8dac013ac43405ea7898406d1c6232cd1adb047a022d55150')

data=c.defaultdict(list)
notice=[]
for l in (folder/'hanja.txt').read_text().splitlines():
 if l.startswith('#'):
  if not data:notice.append(l[2:] if l.startswith('# ') else '')
  continue
 p=l.split(':',2)
 if len(p)==3 and re.fullmatch('[가-힣]',p[0]) and re.fullmatch(r'[\u3400-\u9fff\U00020000-\U0002ffff\uf900-\ufaff]',p[1]):
  data[p[1]].append((p[0],p[2].strip()))
uni=c.defaultdict(dict)
fields={'kHangul','kKorean','kSimplifiedVariant','kTraditionalVariant','kSemanticVariant','kZVariant','kDefinition','kKoreanEducationHanja'}
with zipfile.ZipFile(folder/'Unihan.zip') as z:
 for n in ['Unihan_Readings.txt','Unihan_Variants.txt','Unihan_OtherMappings.txt']:
  for l in z.read(n).decode().splitlines():
   a=l.split('\t')
   if len(a)==3 and a[1] in fields:uni[chr(int(a[0][2:],16))][a[1]]=a[2]
k2={}
with gzip.open(k2_file,'rb') as rd:
 for item in ET.parse(rd).getroot().findall('character'):
  k2[item.findtext('literal')]=[a.text for a in item.findall('reading_meaning/rmgroup/reading') if a.get('r_type')=='korean_h']
pat=re.compile(r'^\s*([\u3400-\u9fff\U00020000-\U0002ffff])\s*\t\s*（([\u3400-\u9fff\U00020000-\U0002ffff])）')
official={}
for page in PdfReader(pdf_file).pages[10:161]:
 for l in page.extract_text().splitlines():
  m=pat.match(l)
  if m:
   assert m[1] not in official or official[m[1]]==m[2]
   official[m[1]]=m[2]
assert len(official)==297 and set(official)<=set(chars) and official['収']=='收'

def rows(ch):
 return [pair for pair in data[ch] if pair[1]]
def forms(ch):
 found=[]
 for r,body in rows(ch):
  for t in body.split(','):
   m=re.fullmatch(r'([가-힣][가-힣\s]*)\s+([가-힣])',t.strip())
   if m and m[2]==r:
    found.append((m[1].strip(),r))
 return list(dict.fromkeys(found))
def variants(x,fields):
 d={}
 for k in fields:
  for s in uni[x].get(k,'').split():
   m=re.match(r'U\+([0-9A-F]{4,6})',s)
   if m:
    y=chr(int(m[1],16))
    if x!=y and forms(y):d[y]=k
 return d

def fit(ch,b):
 targets=[v.strip() for v in re.split('[,;/]',app.get(ch,{}).get('ko','')) if v.strip()]
 e={r for r,t in (s.split(':',1) for s in uni[b].get('kHangul','').split()) if 'E' in t}
 k=app.get(ch,{}).get('kr',[]) or k2.get(ch,[])
 def score(p):
  hun,r=p
  if (hun,r)==preferred.get(ch):return 500
  sim=max((4 if hun==v else 2 if (min(len(hun),len(v))>=2 and (hun.startswith(v) or v.startswith(hun))) else 0 for v in targets),default=0)
  return 5*(r in e)+4*sim+int(r in k) # keep stable original order for equal scores
 return score

result={}
basis=c.Counter()
reference={'込','働','枠','捗'} # Readings exist; context is individual, often Japanese usage rather than an independently common Korean hanja.
for char in chars:
 src=char
 via='direct'
 if char in manual_independent:
  hn,r,license_key,evidence=manual_independent[char]
  src={'滝':'瀧','駄':'馱','弁':'辨'}.get(char,char)
  via='manual'
  if src!=char:
   assert any(sound==r and hn in desc for sound,desc in rows(src)),(char,src,hn)
  rec={'hun':hn,'eum':r,'source':license_key,'evidence':evidence}
 elif char in manual_variant:
  src,hn,r,evidence=manual_variant[char]
  assert (hn,r) in forms(src),(char,src,hn,r)
  via='manualVariant'
  rec={'hun':hn,'eum':r,'source':'libhangul','evidence':evidence}
 else:
  if char in prefer_official or not forms(char):
   alt=official.get(char)
   if alt and forms(alt):
    src=alt
    via='joyo-old-form'
   elif not forms(char):
    for prop in ('kZVariant','kTraditionalVariant'):
     options=variants(char,[prop])
     if len(options)==1:
      src=next(iter(options)); via=prop;break
  choices=forms(src)
  assert choices,(char,src,via)
  ordered=sorted(choices,key=fit(char,src),reverse=True)
  hn,r=ordered[0]
  rec={'hun':hn,'eum':r,'source':'libhangul'}
  if via!='direct':
   rec['via']=via
 if char!=src: rec['sourceChar']=src
 if char in reference:rec['usage']='japanese-reference'
 if char=='咲':rec['note']='한국어 뜻음은 이체자 笑를 기준으로 했습니다. 일본어에서는 꽃이 피는 뜻으로 씁니다.'
 if char=='丼':rec['note']='한국 한자 뜻은 우물입니다. 일본어 どんぶり／どん에서는 그릇이나 덮밥을 뜻합니다.'
 if char=='弁':
  rec['note']='옛 표기와 문맥에 따라 다른 한자에 대응합니다.'
  rec['alternates']=[
   {'hun':'분별할','eum':'변','sourceChar':'辨'}, {'hun':'말잘할','eum':'변','sourceChar':'辯'},
   {'hun':'꽃잎','eum':'판','sourceChar':'瓣'}]
 if char=='枠':rec['note']='표준 한국어 한자어의 표기가 아니라 일본어 わく를 학습하기 위한 참고입니다.'
 assert re.fullmatch(r'[가-힣\s]+',rec['hun']) and re.fullmatch('[가-힣]',rec['eum']),char
 basis[via]+=1
 result[char]=rec
assert list(result)==chars
for char,gold in {'水':'물 수','𠮟':'꾸짖을 질','収':'거둘 수','塡':'메울 전','剝':'벗길 박','頰':'뺨 협','枠':'테두리 화','体':'몸 체','金':'쇠 금','行':'다닐 행','芸':'재주 예','証':'증거 증','学':'배울 학','国':'나라 국'}.items():
 e=result[char];assert e['hun']+' '+e['eum']==gold,(char,e,gold)
assert all(e.get('sourceChar') not in [char,''] for char,e in result.items())
assert result['𠮟']['sourceChar']=='叱'
out.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
(folder/'libhangul-BSD-3-Clause.txt').write_text('\n'.join(notice).strip()+'\n')
print(f'{len(result)}/{len(chars)} filled, {basis}; kHangul on exact glyph: {sum(bool(uni[ch].get("kHangul")) for ch in chars)}, reputable reading only on exact glyph: {sum(bool(k2.get(ch)) for ch in chars)}')
