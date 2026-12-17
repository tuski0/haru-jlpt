import { useEffect, useState } from 'react';
import { PRACTICE_GROUP, type Quiz, type TestResult } from '../lib/progress';
import { useStudySettings } from './study-settings';
import type { Level, Word } from '../lib/vocabulary';
import { Meter, RailIcon } from './rail-design';

export type TestPool = 'all' | 'learned' | 'difficult';
const sources: { id: TestPool; label: string }[] = [
  { id: 'all', label: '급수 전체' }, { id: 'learned', label: '학습한 단어' }, { id: 'difficult', label: '어려운 단어' },
];

export function PracticePreview({ quiz, words, busy, onFocus, pause, begin }: {
  quiz: Quiz;
  words: ReadonlyMap<string, Word>;
  busy: boolean;
  onFocus: (active: boolean) => void;
  pause: () => void;
  begin: () => void;
}) {
  const block = quiz.ids.slice(quiz.index, quiz.index + PRACTICE_GROUP).map(id => words.get(id)!);
  useEffect(() => {
    onFocus(true);
    window.scrollTo(0, 0);
    return () => onFocus(false);
  }, [onFocus]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && !event.isComposing) pause();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, pause]);

  return <section className="lesson-screen practice-preview" aria-label="타이핑 전 단어 익히기">
    <div className="lesson-top">
      <button type="button" className="lesson-close" disabled={busy} aria-label="익히기를 잠시 멈추기" onClick={pause}><RailIcon name="close" /></button>
      <Meter value={quiz.index} total={quiz.ids.length} />
      <strong>{quiz.index + 1}{block.length > 1 && `–${quiz.index + block.length}`} / {quiz.ids.length}</strong>
    </div>
    <div className="preview-content">
      <p className="view-kicker">미리 익히기{quiz.ids.length > PRACTICE_GROUP && ` · ${Math.floor(quiz.index / PRACTICE_GROUP) + 1} / ${Math.ceil(quiz.ids.length / PRACTICE_GROUP)} 묶음`}</p>
      <h1>먼저 {block.length}개를 읽어 보세요</h1>
      <p>다음엔 뜻만 보고 일본어를 써요.</p>
      <ul>{block.map(word => <li className="shelf-row shelf-word" key={word.id}>
        <div><strong lang="ja">{word.w}</strong>{word.r !== word.w && <small lang="ja">{word.r}</small>}</div>
        <span>{word.ko}</span>
      </li>)}</ul>
    </div>
    <div className="lesson-dock"><div className="lesson-actions">
      <button type="button" className="app-primary" disabled={busy} onClick={begin}>가리고 써 보기 <RailIcon name="arrow" /></button>
    </div></div>
  </section>;
}

export default function RailTest({ level, pools, words, saved, last, batches, busy, resume, start, startBatch, discard }: {
  level: Level;
  pools: Record<TestPool, string[]>;
  words: ReadonlyMap<string, Word>;
  saved: Quiz | null;
  last?: TestResult;
  batches: { batch: number; ids: string[] }[];
  busy: boolean;
  resume: () => void;
  start: (ids: string[], count: number, guided: boolean) => void;
  startBatch: (ids: string[], batch: number) => void;
  discard: () => void;
}) {
  const { prefs } = useStudySettings();
  const [pool, setPool] = useState<TestPool>(() => pools.learned.length >= prefs.testSize ? 'learned' : 'all');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const total = Math.min(pools[pool].length, prefs.testSize);
  const misses = last?.missedIds?.filter(id => pools.all.includes(id)) ?? [];
  const savedDone = saved?.guided ? saved.attempts.filter(item => !item.round).length : saved?.index ?? 0;
  const savedTotal = saved?.round && !saved.guided ? saved.wrong.length : saved?.ids.length ?? 0;

  return <div className="rail-test">
    <header className="view-intro workspace-intro">
      <span className="workspace-label">{level} · 한국어 뜻 → 일본어</span>
      <h1>타이핑 테스트</h1>
    </header>
    {last && !saved && <section className="app-sheet test-recap" aria-label="최근 테스트 결과">
      <p className="view-kicker">최근 테스트 결과</p>
      <h2>{last.missedIds ? misses.length ? `아직 헷갈리는 단어 ${misses.length}개` : '모두 기억했어요!' : `${last.total}문항 완료`}</h2>
      <p>첫 시도 {last.correct} / {last.total} 정답{!!last.recovered && ` · 다시 써서 ${last.recovered}개 성공`}</p>
      {!!misses.length && <>
        <button className="simple-row-action" type="button" disabled={busy} onClick={() => start(misses, Math.min(misses.length, prefs.testSize), true)}>
          <span>헷갈린 {misses.length}개{misses.length > prefs.testSize && ` 중 ${prefs.testSize}개`}만 다시 익히기</span><RailIcon name="arrow" />
        </button>
        <details><summary>단어와 뜻 확인</summary>
          <ul>{misses.map(id => {
            const word = words.get(id)!;
            return <li className="shelf-row shelf-word" key={id}>
              <div><strong lang="ja">{word.w}</strong>{word.r !== word.w && <small lang="ja">{word.r}</small>}</div>
              <span>{word.ko}</span>
            </li>;
          })}</ul>
        </details>
      </>}
    </section>}
    {saved ? <section className="app-sheet test-setup">
      <div className="section-split"><h2>풀던 테스트</h2><strong>{savedDone} / {savedTotal}</strong></div>
      <Meter value={savedDone} total={savedTotal} />
      <p>{saved.round ? '헷갈린 단어만 다시 써 볼 차례예요.' : saved.guided === 'preview'
        ? '다음 묶음을 먼저 읽고 시작해요.' : `${saved.index + 1}번째 문항부터 이어서 풀어요.`}</p>
      <button className="app-primary" type="button" disabled={busy} onClick={resume}>이어서 테스트 <RailIcon name="arrow" /></button>
      {saved.kind === 'practice' && (confirmEnd ? <div className="end-confirm">
        <p>지금 풀던 테스트만 지워져요. 학습 기록은 그대로 남아요.</p>
        <div><button type="button" className="app-text-btn" onClick={() => setConfirmEnd(false)}>취소</button>
          <button type="button" className="app-text-btn" disabled={busy} onClick={() => { setConfirmEnd(false); discard(); }}>이번 테스트 지우기</button></div>
      </div> : <button type="button" className="app-text-btn quiet-action" onClick={() => setConfirmEnd(true)}>다른 범위로 시작하기</button>)}
    </section> : <section className="app-sheet test-setup" aria-label="테스트 설정">
      <fieldset className="choice-field">
        <legend>출제 범위</legend>
        <div className="choice-grid">
          {sources.map(({ id, label }) => <button key={id} type="button" aria-pressed={pool === id} onClick={() => setPool(id)} disabled={!pools[id].length}>
            <b>{label}</b><small>{pools[id].length.toLocaleString('ko-KR')}개</small>
          </button>)}
        </div>
      </fieldset>
      <div className="practice-path">
        <div><RailIcon name="book" /><span>{total > PRACTICE_GROUP ? '5개씩 익히기' : '먼저 익히기'}</span></div>
        <RailIcon name="arrow" />
        <div><RailIcon name="type" /><span>가리고 쓰기</span></div>
        <RailIcon name="arrow" />
        <div><RailIcon name="repeat" /><span>오답만 다시</span></div>
      </div>
      <button className="app-primary" type="button" disabled={busy || !total} onClick={() => start(pools[pool], total, true)}>
        타이핑으로 외우기 · {total}개 <RailIcon name="arrow" />
      </button>
      <button className="app-text-btn quiet-action" type="button" disabled={busy || !total} onClick={() => start(pools[pool], total, false)}>
        테스트 시작 · {total}문항 <span>미리 보기 없이</span>
      </button>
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
