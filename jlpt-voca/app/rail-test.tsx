import { useState } from 'react';
import type { Quiz, TestResult } from '../lib/progress';
import { STUDY_SIZES, type StudySize } from '../lib/study-size';
import type { Level } from '../lib/vocabulary';
import { RailIcon } from './rail-design';

export type TestPool = 'all' | 'learned' | 'difficult';
const sources: { id: TestPool; label: string }[] = [
  { id: 'all', label: '급수 전체' }, { id: 'learned', label: '학습한 단어' }, { id: 'difficult', label: '어려운 단어' },
];

export default function RailTest({ level, pools, saved, last, batches, busy, resume, start, startBatch }: {
  level: Level;
  pools: Record<TestPool, string[]>;
  saved: Quiz | null;
  last?: TestResult;
  batches: { batch: number; ids: string[] }[];
  busy: boolean;
  resume: () => void;
  start: (ids: string[], count: number) => void;
  startBatch: (ids: string[], batch: number) => void;
}) {
  const [pool, setPool] = useState<TestPool>('all');
  const [count, setCount] = useState<StudySize>(10);
  const available = pools[pool].length;
  const total = Math.min(available, count);
  const lastCompleted = last && !saved;
  return <div className="rail-test">
    <header className="view-intro workspace-intro">
      <span className="workspace-label"><RailIcon name="quiz" /> {level} · 타이핑</span>
      <h1>테스트</h1>
      <p>한국어 뜻을 보고 일본어를 입력해요.</p>
    </header>
    {saved ? <section className="app-sheet test-setup">
      <h2>풀던 테스트</h2><p>{saved.index + 1}번째 문항부터 계속할 수 있어요.</p>
      <button className="app-primary" type="button" disabled={busy} onClick={resume}>이어서 테스트 <RailIcon name="arrow" /></button>
    </section> : <section className="app-sheet test-setup" aria-label="테스트 설정">
      <fieldset className="choice-field">
        <legend>출제 범위</legend>
        <div className="choice-grid">
          {sources.map(({ id, label }) => <button key={id} type="button" aria-pressed={pool === id} onClick={() => setPool(id)}>
            <b>{label}</b><small>{pools[id].length.toLocaleString('ko-KR')}개</small>
          </button>)}
        </div>
      </fieldset>
      <fieldset className="choice-field"><legend>문항 수</legend>
        <div className="choice-grid compact">
          {STUDY_SIZES.map(n => <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)}>{n}문항</button>)}
        </div>
      </fieldset>
      <button className="app-primary" type="button" disabled={busy || !total} onClick={() => start(pools[pool], total)}>
        {total ? `테스트 시작 · ${total}문항` : '이 범위에 출제할 단어가 없어요'}{total > 0 && <RailIcon name="arrow" />}
      </button>
      <p className="test-note">여기서 푼 자유 테스트는 오늘의 학습이나 복습 일정에 영향을 주지 않아요.</p>
    </section>}
    {lastCompleted && <section className="app-sheet test-result" aria-label="최근 테스트 결과">
      <div><h2>최근 테스트 결과</h2><p>맞힌 문제</p></div>
      <strong>{last.correct} <span>/ {last.total}</span></strong>
    </section>}
    {!!batches.length && <section className="app-sheet secondary-study">
      <h2>묶음 2차 테스트</h2>
      <p>앞서 30개 묶음에서 모른 단어만 나와요.</p>
      {batches.map(({ batch, ids }) => <button className="simple-row-action" type="button" key={batch} disabled={busy || Boolean(saved)} onClick={() => startBatch(ids, batch)}>
        <span>{batch + 1}번째 묶음 2차 테스트 <small>{ids.length}문항</small></span><RailIcon name="arrow" />
      </button>)}
    </section>}
  </div>;
}
