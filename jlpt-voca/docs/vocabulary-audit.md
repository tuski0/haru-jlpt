# JLPT 단어 데이터 정리

8,025개 카드를 대상으로 표제어·저장된 읽기·뜻·표기 구분자·급수·순서·ID를 검사했습니다. 같은 표기와 읽기가 완전히 일치하는 카드는 없었으며, 뜻이 같고 실제 표기나 읽기가 서로 다른 것으로 검토된 63개 행은 대표 카드에 합쳤습니다. 별도의 뜻 카드가 이미 있는 紅葉 복합 카드 1개도 새 학습에서 제외했습니다. 서로 다른 의미를 가진 동형어나 동음어는 보존했습니다. 자료는 비공식 JLPT 분류이며, 한국어 번역 전 항목을 전문가가 검수한 것은 아닙니다. 정확한 변경 목록은 `vocabulary-audit.json`을 참고하세요.

- 새 학습 목록: `jlpt-words.json`
- 이미 진행 중인 시험·카드에서만 참조하는 제외 원본: `archived-words.json`
- 원본 묶음 슬롯과 ID 매핑: `catalog-history.json`. 기존 30개 묶음 번호는 유지합니다. 정리한 카드가 있었던 새 묶음의 분량은 30장보다 적을 수 있습니다.
- 새 일일 학습에서는 감탄사 ああ를 첫 30개 뒤로 미루고 뜻에 쓰이는 상황을 덧붙였습니다. 기존에 시작한 학습의 순서는 유지합니다.

재현: 원본 GitHub main의 커밋 `83fab6453e42fc01f4f83d06f570c41069db0529`에서 `jlpt-voca/jlpt-words.json`을 꺼내 `python3 scripts/clean-vocabulary.py ORIGINAL.json OUTPUT_DIR`을 실행합니다. 스크립트가 원본 SHA-256을 검사합니다. 소재의 출처 및 사용 조건은 저장소 상위 README와 JSON의 `source` 항목을 유지합니다.

「ああ」의 감탄사 쓰임 참고: [데지타루 다이지센 및 일본국어대사전](https://kotobank.jp/word/%E5%97%9A%E5%91%BC-420508).

## N5·N4 초반 학습 검토

별도로 N5와 N4의 첫 일일 학습 30개씩을 살펴보고, N5 11개와 N4 9개 뜻 또는 용법을 보완했습니다. 원본 ID, 급수, 학습 순서와 정답 표기는 그대로입니다. 이 검토는 전체 7,961개 번역의 전문가 검수를 뜻하지 않습니다.

- 2인칭: [일본국제교류기금 Irodori 문법](https://www.irodori.jpf.go.jp/assets/data/Grammar_all.pdf#page=3)
- 가족 호칭: [일본국제교류기금 Marugoto](https://marugoto.jpf.go.jp/assets/docs/about/elementary2_competences_contents.pdf#page=1)
- 동음이의어: [일본 문화청 자료: 暑い·熱い·厚い](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/sisaku/enkaku/pdf/h08_big_02.pdf#page=18)
- 의미 구분: [すっと](https://kotobank.jp/word/%E3%81%99%E3%81%A4%E3%81%A8-3212738), [しっかり](https://kotobank.jp/word/%E7%A2%BA%E3%82%8A-521135), [生きる](https://kotobank.jp/word/%E7%94%9F%E3%81%8D%E3%82%8B-431376), [沸く](https://kotobank.jp/word/%E6%B2%B8%E3%81%8F-664873), [やはり](https://kotobank.jp/word/%E7%9F%A2%E5%BC%B5-2089265), [一月](https://kotobank.jp/word/%E4%B8%80%E6%9C%88-433222)

## 전 급수 학습 적합성 점검 (2026-12-18)

활성 7,961개 ID와 보관 64개를 구조 검사했고, N5 717 / N4 667 / N3 2,134 / N2 1,871 / N1 2,686의 급수별 목록을 표제·읽기·뜻 수준에서 확인했습니다. 일부 카드가 여러 급수에 속합니다. 개별 사전 근거는 수정 후보를 중심으로 대조했으며, 전 항목을 사전·원어민 두 사람이 각각 검증한 것은 아닙니다.

- 첫 점검 이후 187개 카드의 뜻 또는 주석을 보완했습니다. 근거 목록은 `scripts/vocabulary-review-patches.json`에 남겼습니다. `answers`는 원본 이력이고 현재 앱은 일본어 답안만 채점합니다. 사전 대조에서 제안한 한국어 채점용 교정은 검토 기록 안에 별도로 보관합니다.
- N1 37개 카드에서 누락된 같은 단어의 표기 44개를 인정합니다. 예: 取扱 / 取り扱い, 申込 / 申し込み. 일본 문화청 [送り仮名の付け方](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/okurikana/honbun06.html)과 사전 표기를 참고했습니다. 표제·ID 및 학습 기록은 바꾸지 않았습니다.
- ×는 읽기만 채점합니다. 빈칸 문법 표현 いくら〜ても는 카드에 남기되 새 타이핑 퀴즈에서는 출제하지 않습니다.
- 합쳐야 할 근거와 이력 이관이 명확하지 않은 동음·이형 표현은 삭제하지 않았습니다. N3 사전 매칭 확인에는 [EDRDG JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)를 사용했습니다.

## 일상 표기 점검 (2026-12-20)

활성 카드 **7,961개** 전체를 대상으로 표제·읽기를 대조해 **217개**의 첫 표기를 바꿨습니다. 급수별 N5 22 / N4 17 / N3 45 / N2 56 / N1 79건입니다(급수 중복 포함). 새 대표 표기 중 가나만 쓰는 것이 140건, 한자와 가나를 함께 쓰는 것이 77건입니다. 급수·순번·뜻·읽기·ID·원본 행·기존 진도와 64개 보관 카드는 바꾸지 않았습니다.

**선정 근거.**
- [일본 국립국어연구소 BCCWJ 표기표 1.1](https://clrd.ninjal.ac.jp/bccwj/bcc-chu.html)의 어휘소·읽기·품사·실제 표기 빈도와 [EDRDG JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)의 표기·읽기·어의 제한을 대조했습니다. 후보를 코퍼스 통계만으로 일괄 치환하지 않았습니다. 현대 **문어** 자료이지 모든 구어·장르·시기의 순위는 아닙니다.
- 181건은 뜻을 확인한 단어에서 해당 코퍼스 행의 새 표기가 30회 이상이고 기존 표기의 2배 이상인 경우입니다. 동음어·고유명·보조동사·활용형이 섞인 빈도와 단순 숫자 표기는 근거로 삼지 않았습니다. 사전 근거 28건은 매칭된 단어의 해당 어의에 모두 “usually kana” 표지가 있는 경우입니다. 빈도가 비슷하면 일반적인 학습 표기를 택한 경우도 있으므로 모든 수정이 빈도 차이 2배를 뜻하지는 않습니다.
- 나머지 8건은 학습 교재와 사전의 어휘별 표기를 근거로 선정했습니다. [국제교류기금 교재](https://www.jpf.go.jp/j/urawa/j_rsorcs/textbook/setsumei_pdf/setsumei11_1.pdf)와 [도쿄외국어대 기초 어휘](https://coelang.tufs.ac.jp/modules/ja/vmod/v_kisogoi.php)는 **朝ごはん·昼ごはん·晩ごはん**을 씁니다. 코퍼스에서 朝ごはん은 276/440회(朝ご飯 125, 朝御飯 35)지만, 세 끼 모두 같은 빈도 순위라고 단정하지 않았습니다. [이로도리 어휘집](https://www.irodori.jpf.go.jp/assets/data/wordlist_ZZ.pdf)의 ご無沙汰, [문화청의 접두사 표기 설명](https://www.bunka.go.jp/seisaku/bunkashingikai/kokugo/kokugo_kadai/iinkai_40/pdf/92797601_01.pdf)과 JMdict의 お世辞 등도 참고했습니다.
- 예: 沢山 → たくさん, 下さい → ください, 御覧 → ご覧, 思い付く → 思いつく. 학습카드와 정답 피드백에는 선택한 형태만 표기합니다. 검토한 종전 표기는 검색 및 정답으로 보존하지만 앱 입력기의 추천에는 다시 넣지 않습니다. 朝ごはん은 朝ご飯·朝御飯도 인정하지만 あさごはん은 표기 테스트 오답입니다. たくさん 자체가 대표인 카드는 그대로 정답입니다.
- 서로 다른 기존 카드가 동일한 표기·읽기로 겹치거나 뜻별 판단 근거가 약하면 보류했습니다. 예: 掻く(긁다)와 별도의 かく, 生る(열매가 맺히다)와 なる(되다). 取る·撮る, 会う·合う는 동음어라는 이유로 정답을 공유하지 않습니다. 코퍼스와 사전으로 7,961개 모두의 개별 표기 우위를 확인했다는 뜻이 아닙니다.

**재현.** ID별 전후·근거·확인 가능한 어휘소/사전 ID는 `scripts/preferred-spellings.json`에 있습니다. `python scripts/check-preferred-spellings.py`로 현재 덱을, 위 원본 생성기와 `verify-vocabulary.py`로 기존 8,025개 ID·273개 묶음 보존 및 재현성을 검사합니다. 외부 파일 검증: `python scripts/check-preferred-spellings.py --bccwj BCCWJ_WritingFormTable.xlsx --jmdict JMdict_e.gz` (openpyxl, lxml 필요). [JMdict 다운로드](https://www.edrdg.org/pub/Nihongo/JMdict_e.gz)는 갱신되므로 나중에 차이가 날 수 있습니다. 사용본 SHA-256: BCCWJ `2c069605b7a64a2d6b09e3086b14ed92fb4a497b1f279bc9bb9478b773f940af`, JMdict `d566263c47958eeb37a4fc1f321619095c4b7646a4f9436256f58d6a035f340a`. 전체 외부 원본은 저장소에 재배포하지 않습니다.

## 카드 앞면에 표기를 하나만 (2026-12-21)

N5~N1의 기존 활성 7,961개 카드의 앞면 전체를 검사했습니다. 기호로 표제를 나열한 28건(세미콜론 29개)을 발견해 `scripts/combined-headwords.json`에서 하나씩 정리했습니다. 접두사·접미사의 물결 기호와 정상적인 복수 독음은 표제 나열이 아니므로 제거하지 않았습니다.

- **카드를 분리:** 足(발목 아래의 발) / 脚(사람의 다리 또는 가구의 받침), 回る(돌다) / 回す(돌리다), 初め(처음·초반) / 始め(시작). 足는 다리 전체를 가리키기도 합니다. 채점 질문의 뜻을 좁혀 구분합니다. 이미 독립 카드가 있던 四角・四角い, 絨毯・カーペット, 堅い・硬い 등은 중복을 만들지 않고 재사용합니다. 단위는 キログラム과 キロメートル로 표시·채점하며 두 단위의 줄임말 キロ는 보충 설명과 검색에서 보존합니다.
- **이형을 숨김:** 川／河, コンピューター／コンピュータ처럼 허용되는 표현은 대표 하나를 앞면에 놓고, 뜻을 열면 용례를 확인할 수 있습니다. 검색 별칭과 문항의 정답 집합은 구분합니다. 실제 분리한 글자(예: 脚)는 검색에서 별개 카드로 찾을 수 있고, 공통 읽기(あし)는 둘 다 찾습니다. 실제 발음이 다른 쌍은 글자 변환 후보도 알맞은 읽기에만 넣습니다.
- **진도:** 기존 8,025개 ID와 273개 묶음의 기존 위치는 유지했습니다. 같은 의미의 기존 카드로 옮긴 ある·四角·パート의 옛 ID도 이어서 읽을 수 있습니다. 새 ID 3개는 예전 카드의 학습 여부를 물려받지 않습니다. 새로 시작하는 일일 학습에서는 분리한 단어가 원래 카드 옆에 나오고, 이미 열린 묶음의 위치를 보존하려고 해당 급수의 묶음에는 끝의 추가 묶음으로 두었습니다.

참고: 일본 문화청 [이자 동훈 한자 쓰임](https://www.bunka.go.jp/seisaku/bunkashingikai/kokugo/shoiinkai/iinkai_07/pdf/shiryo_2.pdf#page=7), [상용한자 음훈 색인](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/joyokanjisakuin/), [외래어 표기 예시](https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/gairai/huroku02.html), [EDRDG JMdict](https://www.edrdg.org/jmdict/j_jmdict.html). 전체 스캔은 표제 나열에 대한 검증이며 모든 한국어 뜻의 검수를 의미하지 않습니다.
