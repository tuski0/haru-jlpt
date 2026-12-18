import { useEffect, useRef, useState } from 'react';
import type { Mark } from '../lib/joyo';
import { recallMark, type RecallItem } from '../lib/joyo-recall';

type RecallSession = { queue: readonly RecallItem[]; remaining?: number; withoutExamples?: number };

export function KanjiRecall({ session, save, close }: {
  session: RecallSession; save: (glyph: string, mark: Mark) => Promise<boolean>; close: () => void;
}) {
  const { queue, remaining = 0, withoutExamples = 0 } = session;
  const [index, setIndex] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [hadMiss, setHadMiss] = useState(false);
  const [missed, setMissed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const revealControl = useRef<HTMLButtonElement>(null);
  const shownAnswer = useRef<HTMLDivElement>(null);
  const current = queue[index];
  const card = current?.cards[cardIndex];
  useEffect(() => {
    if (!current) heading.current?.focus();
    else if (revealed) shownAnswer.current?.focus();
    else revealControl.current?.focus();
  }, [current, cardIndex, revealed]);

  async function rate(result: 'known' | 'miss') {
    if (!current || !revealed || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    const last = cardIndex + 1 === current.cards.length;
    const mark = recallMark(result, hadMiss, last);
    const ok = !mark || await save(current.glyph, mark);
    pending.current = false;
    setBusy(false);
    if (!ok) { setFailed(true); return; }
    const missedThisGlyph = hadMiss || result === 'miss';
    setRevealed(false);
    if (last) {
      if (missedThisGlyph) setMissed(value => value + 1);
      setHadMiss(false);
      setCardIndex(0);
      setIndex(value => value + 1);
    } else {
      setHadMiss(missedThisGlyph);
      setCardIndex(value => value + 1);
    }
  }

  return <section className="joyo-recall" aria-label="한자 단어 읽기 확인">
    <div className="section-split">
      <h2 ref={heading} tabIndex={-1}>{current ? '단어로 읽기' : '읽기 확인 완료'}</h2>
      {current && <span>한자 {index + 1} / {queue.length} · 단어 {cardIndex + 1} / {current.cards.length}</span>}
    </div>
    {current && card ? <>
      <p className="joyo-recall-prompt">이 단어를 어떻게 읽는지 먼저 떠올려 보세요.</p>
      <div className="joyo-recall-word" lang="ja">{[...card.word].map((char, i) => char === current.glyph ? <strong key={i}>{char}</strong> : <span key={i}>{char}</span>)}</div>
      {!revealed ? <button className="app-primary" type="button" ref={revealControl} onClick={() => setRevealed(true)}>읽기·뜻 확인</button> : <>
        <div className="joyo-recall-answer" ref={shownAnswer} tabIndex={-1}>
          <b lang="ja">{card.readings.join(' · ')}</b><span>{card.meaning}</span>
        </div>
        <div className="kanji-mark">
          <button type="button" disabled={busy} onClick={() => void rate('miss')}>헷갈렸어요</button>
          <button type="button" disabled={busy} onClick={() => void rate('known')}>읽을 수 있었어요</button>
        </div>
        {failed && <p role="alert">학습 표시를 저장하지 못했어요. 다시 눌러 주세요.</p>}
      </>}
    </> : <>
      <p role="status">{queue.length - missed}자 확인 · {missed}자 다시 보기</p>
      {remaining > 0 && <p>이번에 풀지 않은 {remaining}자는 다음 회차에 남아 있어요.</p>}
      {withoutExamples > 0 && <p>연결 단어가 없는 {withoutExamples}자는 ‘다시 볼 한자’ 목록에 남겨뒀어요.</p>}
      <button className="app-primary" type="button" onClick={close}>한자 화면으로 돌아가기</button>
    </>}
  </section>;
}
