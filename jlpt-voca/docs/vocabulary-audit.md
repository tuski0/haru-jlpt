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
