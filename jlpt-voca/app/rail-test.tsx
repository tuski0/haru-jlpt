import { useState } from 'react';
import type { Quiz, TestResult } from '../lib/progress';
import { useStudySettings } from './study-settings';
import { displayedMeaning, displayedReading, type Level, type Word } from '../lib/vocabulary';
import { Meter, RailIcon } from './rail-design';
import { StationHeading, StationSign } from './station-heading';

export type TestPool = 'all' | 'learned' | 'difficult';
const sources: { id: TestPool; label: string }[] = [
  { id: 'all', label: '급수 전체' }, { id: 'learned', label: '학습한 단어' }, { id: 'difficult', label: '어려운 단어' },
];

export default function RailTest({ level, pools, today, words, saved, awaitingExplanation, last, batches, busy, resume, start, startBatch, discard, onStudy, resumeCourse, picker }: {
  picker: React.ReactNode;
  level: Level;
  pools: Record<TestPool, string[]>;
  today: { ids: string[]; excluded: number };
  words: ReadonlyMap<string, Word>;
  saved: Quiz | null;
  awaitingExplanation?: boolean;
  last?: TestResult;
  batches: { batch: number; ids: string[] }[];
  busy: boolean;
  resume: () => void;
  start: (ids: string[], count: number, ordered?: boolean) => void;
  startBatch: (ids: string[], batch: number) => void;
  discard: () => void;
  onStudy?: () => void;
  resumeCourse?: () => void;
}) {
  const { prefs } = useStudySettings();
  const [pool, setPool] = useState<TestPool>(() => pools.learned.length >= prefs.testSize ? 'learned' : 'all');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const total = Math.min(pools[pool].length, prefs.testSize);
  const misses = last?.missedIds?.filter(id => pools.all.includes(id)) ?? [];
  const savedDone = saved?.guided ? saved.attempts.filter(item => !item.round).length : saved?.index ?? 0;
  const savedTotal = saved?.round && !saved.guided ? saved.wrong.length : saved?.ids.length ?? 0;

  return <div className="rail-test station-workspace">
    <StationHeading number="02" name={`${level} · 기억 확인`} title="타이핑 테스트" note="한국어 뜻을 보고 일본어 표기로 답해 보세요." />
    {picker}
    {!saved && awaitingExplanation && <section id="other-test-section" tabIndex={-1} className="app-sheet test-setup"><h2>마지막 오답 풀이</h2><button type="button" className="app-primary" disabled={busy} onClick={resume}>이어서 테스트</button></section>}
    {saved ? <section id="other-test-section" tabIndex={-1} className="app-sheet test-setup pass-card">
      <StationSign icon="type">진행 중인 테스트</StationSign>
      <div className="section-split"><h2>풀던 테스트</h2><strong>{savedDone} / {savedTotal}</strong></div>
      <Meter value={savedDone} total={savedTotal} />
      <p>{saved.round ? '헷갈린 단어만 다시 써 볼 차례예요.' : `${saved.index + 1}번째 문항부터 이어서 풀어요.`}</p>
      <button className="app-primary" type="button" disabled={busy} onClick={resume}>이어서 테스트 <RailIcon name="arrow" /></button>
      {saved.kind === 'practice' && (confirmEnd ? <div className="end-confirm">
        <p>지금 풀던 테스트만 지워져요. 학습 기록은 그대로 남아요.</p>
        <div><button type="button" className="app-text-btn" onClick={() => setConfirmEnd(false)}>취소</button>
          <button type="button" className="app-text-btn" disabled={busy} onClick={() => { setConfirmEnd(false); discard(); }}>이번 테스트 지우기</button></div>
      </div> : <button type="button" className="app-text-btn quiet-action" onClick={() => setConfirmEnd(true)}>다른 범위로 시작하기</button>)}
    </section> : <section id={awaitingExplanation ? undefined : "other-test-section"} tabIndex={-1} className="app-sheet test-setup pass-card" aria-label="테스트 설정">
      <StationSign icon="type">{today.ids.length ? `오늘의 출제표 · ${today.ids.length}문항` : `${level} · 오늘의 출제표`}</StationSign>
      <h2>오늘 배운 단어</h2>
      <p>{today.ids.length ? '오늘의 학습에서 본 순서 그대로, 답안을 미리 보지 않고 풀어요.'
        : today.excluded ? '오늘 완료한 단어 중 타이핑으로 채점할 수 있는 항목이 없어요.'
        : '오늘의 학습을 마치면, 본 단어를 같은 순서로 테스트할 수 있어요.'}</p>
      {today.ids.length > 0 && <button className="app-primary" type="button" disabled={busy} onClick={resumeCourse ?? (() => start(today.ids, today.ids.length, true))}>
        {resumeCourse ? '오늘 배운 단어 테스트 이어서' : '오늘 배운 단어 테스트'} · {today.ids.length}문항 <RailIcon name="arrow" />
      </button>}
      {!today.ids.length && !today.excluded && onStudy && <button className="app-primary" type="button" disabled={busy} onClick={onStudy}>오늘의 학습으로 <RailIcon name="arrow" /></button>}
      {today.ids.length > 0 && today.excluded > 0 && <p>정답을 하나로 구분하기 어려운 {today.excluded}개는 제외했어요.</p>}
      <details className="test-other-scopes" open={today.excluded > 0 && !today.ids.length || undefined}>
        <summary><span>다른 범위로 테스트</span><RailIcon name="chevron" /></summary>
        <fieldset className="choice-field">
          <legend>출제 범위</legend>
          <div className="choice-grid">
            {sources.map(({ id, label }) => <button key={id} type="button" aria-pressed={pool === id} onClick={() => setPool(id)} disabled={!pools[id].length}>
              <b>{label}</b><small>{pools[id].length.toLocaleString('ko-KR')}개</small>
            </button>)}
          </div>
        </fieldset>
        <button className="app-primary" type="button" disabled={busy || !total} onClick={() => start(pools[pool], total)}>
          테스트 시작 · {total}문항 <RailIcon name="arrow" />
        </button>
      </details>
    </section>}
    {last && !saved && <section className="app-sheet test-recap" aria-label="최근 테스트 결과">
      <StationSign icon="check">최근 테스트 결과</StationSign>
      <h2>{last.missedIds ? misses.length ? `아직 헷갈리는 단어 ${misses.length}개` : '모두 기억했어요!' : `${last.total}문항 완료`}</h2>
      <p>첫 시도 {last.correct} / {last.total} 정답{!!last.recovered && ` · 다시 써서 ${last.recovered}개 성공`}</p>
      {!!misses.length && <>
        <button className="simple-row-action" type="button" disabled={busy} onClick={() => start(misses, Math.min(misses.length, prefs.testSize), true)}>
          <span>헷갈린 {misses.length}개{misses.length > prefs.testSize && ` 중 ${prefs.testSize}개`}만 다시 테스트</span><RailIcon name="arrow" />
        </button>
        <details><summary>단어와 뜻 확인</summary>
          <ul>{misses.map(id => {
            const word = words.get(id)!;
            return <li className="shelf-row shelf-word" key={id}>
              <div><strong lang="ja">{word.w}</strong>{displayedReading(word) !== word.w && <small lang="ja">{displayedReading(word)}</small>}</div>
              <span>{displayedMeaning(word)}</span>
            </li>;
          })}</ul>
        </details>
      </>}
    </section>}
    {!!batches.length && <section className="app-sheet secondary-study">
      <h2>묶음 2차 테스트</h2>
      <p>앞서 30개 묶음에서 모른 단어만 나와요.</p>
      {batches.map(({ batch, ids }) => <button className="simple-row-action" type="button" key={batch} disabled={busy || Boolean(saved)} onClick={() => startBatch(ids, batch)}>
        <span>{batch + 1}번째 묶음 2차 테스트 <small>{ids.length}문항</small></span><RailIcon name="arrow" />
      </button>)}
    </section>}
    {!saved && <p className="learn-note"><RailIcon name="history" />자유 연습은 복습 일정에 영향을 주지 않아요.</p>}
  </div>;
}
