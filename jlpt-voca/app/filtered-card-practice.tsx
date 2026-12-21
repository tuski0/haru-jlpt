import { useEffect, useRef, useState } from 'react';
import type { Word } from '../lib/vocabulary';
import FocusSession from './focus-session';
import { Meter, RailIcon } from './rail-design';
import { RatingUndoContext, RatingUndoSlot, RATING_UNDO_MS } from './rating-undo';
import VocabRecallCard from './vocab-recall-card';

// The caller snapshots the complete filtered result, never a display page. This
// deliberate free-practice boundary has no access to a persisted progress writer.
export default function FilteredCardPractice({ words, onFocus, close }: {
  words: readonly Word[]; onFocus: (active: boolean) => void; close: () => void;
}) {
  const [round, setRound] = useState(() => ({ queue: words, answers: [] as boolean[], undoUntil: 0 }));
  const index = round.answers.length;
  const card = round.queue[index];
  const last = round.queue[index - 1];
  const summary = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!card) summary.current?.focus(); }, [card]);
  useEffect(() => {
    const deadline = round.undoUntil;
    if (!deadline) return;
    const timer = window.setTimeout(() => setRound(value => value.undoUntil === deadline
      ? { ...value, undoUntil: 0 } : value), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [round.undoUntil]);

  function rate(known: boolean) {
    const undoUntil = Date.now() + RATING_UNDO_MS;
    setRound(value => value === round && card ? { ...value, answers: [...value.answers, known], undoUntil } : value);
  }
  function undo() {
    setRound(value => value.answers.length && value.undoUntil > Date.now()
      ? { ...value, answers: value.answers.slice(0, -1), undoUntil: 0 } : value);
  }

  const misses = card ? [] : round.queue.filter((_, i) => !round.answers[i]);
  return <RatingUndoContext.Provider value={last && round.undoUntil
    ? { word: last.w, known: round.answers[index - 1], onUndo: undo, disabled: false } : null}>
    <FocusSession onFocus={onFocus} onPause={close} busy={false}>
      {card ? <section className="lesson-screen" aria-label="어려운 단어 자유 복습">
        <div className="lesson-top">
          <button type="button" className="lesson-close" aria-label="자유 복습을 끝내고 단어장으로" onClick={close}><RailIcon name="close" /></button>
          <Meter value={index} total={round.queue.length} />
          <strong>{index + 1} / {round.queue.length}</strong>
        </div>
        <VocabRecallCard key={card.id} word={card} reviewing busy={false} onRate={rate}
          label={<div className="lesson-type"><RailIcon name="repeat" /> 어려운 단어 · 자유 복습</div>} />
      </section> : <section className="lesson-screen lesson-complete" aria-label="자유 복습 결과">
        <div className="lesson-top complete-top"><span>자유 복습 결과</span></div>
        <div className="complete-content">
          <p className="view-kicker">어려운 단어</p>
          <h1 tabIndex={-1} ref={summary}>{round.queue.length}개를 다시 봤어요</h1>
          <dl className="complete-score">
            <div><dt>아는 단어</dt><dd>{index - misses.length}개</dd></div>
            <div><dt>모르는 단어</dt><dd>{misses.length}개</dd></div>
          </dl>
        </div>
        <div className="lesson-dock">
          <RatingUndoSlot />
          <div className="lesson-actions">
            {misses.length > 0 && <button type="button" className="app-secondary" onClick={() => setRound({ queue: misses, answers: [], undoUntil: 0 })}>
              모른 {misses.length}개 다시 보기
            </button>}
            <button type="button" className="app-primary" onClick={close}>단어장으로 돌아가기 <RailIcon name="arrow" /></button>
          </div>
        </div>
      </section>}
    </FocusSession>
  </RatingUndoContext.Provider>;
}
