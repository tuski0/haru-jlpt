import { RatingUndoSlot } from './rating-undo';
import { useEffect } from 'react';
import type { CourseRun, Scope } from '../lib/study-cycle';
import type { TestResult } from '../lib/progress';
import type { Word } from '../lib/vocabulary';
import { RailIcon } from './rail-design';

export default function VocabOutcome({ scope, run, result, level, words, onFocus, onLeave, onRetry }: {
  scope: Scope; run?: CourseRun; result?: TestResult; level: string; words: ReadonlyMap<string, Word>;
  onFocus: (active: boolean) => void; onLeave: () => void; onRetry?: (ids: string[]) => void;
}) {
  useEffect(() => {
    onFocus(true); window.scrollTo(0, 0);
    return () => onFocus(false);
  }, [onFocus]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) onLeave(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onLeave]);
  const misses = result?.missedIds?.filter(id => words.has(id)) ?? [];
  return <section className="lesson-screen lesson-complete" aria-label="학습 결과">
    <div className="lesson-top complete-top"><span>학습 결과</span><span>{level}</span></div>
    <div className="complete-content">
      <p className="view-kicker">{scope === 'daily' ? '오늘의 학습 완료' : scope === 'batch' ? '단어장 학습 완료' : '테스트 완료'}</p>
      <h1>{scope === 'daily' ? '한 역 더 도착!' : scope === 'batch' ? '한 묶음을 마쳤어요!' : '테스트를 마쳤어요.'}</h1>
      <RatingUndoSlot />
      <dl className="complete-score">
        {run && <div><dt>카드</dt><dd>{run.cards}개</dd></div>}
        {!!run?.reviewed && <div><dt>복습</dt><dd>{run.reviewed}개</dd></div>}
        {result && <div><dt>테스트 정답</dt><dd>{result.correct} / {result.total}</dd></div>}
      </dl>
      {!misses.length && result && <p>{result.correct === result.total ? '모두 기억했어요!' : '이번 테스트 기록을 저장했어요.'}</p>}
      {!!misses.length && <div className="lesson-misses"><details>
        <summary>아직 헷갈리는 단어 {misses.length}개</summary>
        <ul>{misses.map(id => { const w = words.get(id)!; return <li key={id}><b lang="ja">{w.w}</b><span>{w.r} · {w.ko}</span></li>; })}</ul>
      </details></div>}
    </div>
    <div className="lesson-dock"><div className="lesson-actions">
      {!!misses.length && onRetry && <button type="button" className="app-secondary" onClick={() => onRetry(misses)}>헷갈린 {misses.length}개만 다시 테스트</button>}
      <button type="button" className="app-primary" onClick={onLeave}>{scope === 'daily' ? '학습으로 돌아가기' : scope === 'batch' ? '단어장으로 돌아가기' : '테스트 메뉴로'} <RailIcon name="arrow" /></button>
    </div></div>
  </section>;
}
