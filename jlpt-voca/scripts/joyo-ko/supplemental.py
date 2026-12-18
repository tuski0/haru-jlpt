# Supplemental cards, each with lexical or variant evidence.
WK='https://ko.wiktionary.org/w/index.php'
U='https://www.unicode.org/reports/tr38/'
def wk(c,rev): return WK+'?title='+c+'&oldid='+str(rev)
# Source char and representative meanings explicitly reviewed instead of choosing
# a libhangul row's first entry blindly. Different scripts are not substituted in glyph keys.
manual_variant={
    '閲':('閱','볼','열','Unicode definition+KS educational form, same Korean reading YEL'),
    '既':('旣','이미','기','Unicode definition+KS educational form, same Korean reading KI'),
    '亀':('龜','거북','귀','https://www.law.go.kr/LSW/flDownload.do?bylClsCd=110201&flSeq=153523507#page=1'),
    '毀':('毁','헐','훼','Unicode kSimplifiedVariant and libhangul explicitly 毀의 俗字'),
    '教':('敎','가르칠','교','https://www.law.go.kr/LSW/flDownload.do?bylClsCd=110201&flSeq=153523507#page=1'),
    '歳':('歲','해','세','Unicode kSemanticVariant and Korean reading SEY'),
    '咲':('笑','웃음','소','Unicode kSemanticVariant and Korean reading SO; Japanese has the distinct gloss 꽃피다'),
    '舎':('舍','집','사','https://en.wiktionary.org/wiki/%E8%88%8E#Japanese'),
    '尚':('尙','오히려','상','Unicode identical definition and Korean reading SANG'),
    '青':('靑','푸를','청','Unicode identical definition and Korean reading CHENG'),
    '清':('淸','맑을','청','Unicode identical definition and Korean reading CHENG'),
    '闘':('鬪','싸움','투','https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf'),
    '姫':('姬','계집','희','Unicode identical definition and Korean reading HUY; the gloss is traditional, not a recommended modern reference to a woman.'),
    '餅':('餠','떡','병','Unicode kSemanticVariant and Korean reading PYENG'),
    '舗':('鋪','펼','포','Unicode: related 店舗/店鋪 forms; the Korean reference gloss is from 鋪.'),
}
# For these few cases the source supplied the Korean sound and a gloss separately, or
# specified a mixed Japanese form. Display as a Korean reference, not an official standard.
manual_independent={
    '畝':('밭이랑','무','libhangul','one-token gloss and sound in libhangul row'),
    '柿':('감나무','시','libhangul','one-token gloss and sound in libhangul row'),
    '艦':('싸움배','함','libhangul','one-token gloss and sound in libhangul row'),
    '強':('강할','강','libhangul','one-token gloss and sound in libhangul row'),
    '購':('살','구','libhangul','strip inline synonymous explanation 구입할'),
    '潤':('불을','윤','libhangul','one-token gloss and sound in libhangul row'),
    '踊':('뛸','용','libhangul','one-token gloss and sound in libhangul row'),
    '駄':('짐 실을','타','libhangul','libhangul 駄 points to 馱; meaning and sound cross-checked against 馱'),
    '滝':('적실','롱','libhangul','旧字 瀧 (Jōyō official table) gloss and reading in the dictionary'),
    '込':('담을','입','wiktionary',wk('込',4039461)),
    '捗':('진척될','척','unihan',U+'#kHangul'),
    '働':('일할','동','unihan',U+'#kKorean'),
    '枠':('테두리','화','wiktionary',wk('枠',4759804)),
    '丼':('우물','정','wiktionary',wk('丼',3996387)),
    '塡':('메울','전','nikl','https://www.korean.go.kr/nkview/nklife/1999_2/1999_0205.pdf#page=23'),
    # Modern Japanese 弁 groups several distinct old forms. There is no single equivalent.
    '弁':('분별할','변','libhangul+official','Representative for 辨 only; 瓣 and 辯 are separately available in alternate senses.'),
}
# Use official older equivalent for the Japanese sense where the same simplified
# glyph happens to have a divergent, unrelated historical Korean reading.
prefer_official=set('円塩仮缶芸欠県蚕糸証窃潜装即体台担胆虫点灯党並弥予余錬')
preferred={
 '水':('물','수'), '𠮟':('꾸짖을','질'), '収':('거둘','수'), '剝':('벗길','박'), '頰':('뺨','협'),
 '金':('쇠','금'), '止':('그칠','지'), '行':('다닐','행'), '渓':('시내','계'), '岳':('큰 산','악'),
 '県':('고을','현'),'芸':('재주','예'),'欠':('이지러질','결'),'台':('능','대'),'点':('검은 점','점'),
 '予':('미리','예'),'余':('남을','여'),'錬':('불릴','련'),'缶':('물동이','관'),'華':('빛날','화'),
 '体':('몸','체'),'衛':('호위할','위'),'統':('거느릴','통'),'港':('항구','항'),
}
