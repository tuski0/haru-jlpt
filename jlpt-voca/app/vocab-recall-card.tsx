import { useId, useRef, useState, type ReactNode } from 'react';
import { displayedMeaning, displayedReading, type Word } from '../lib/vocabulary';
import KanjiDetails from './kanji-details';
import { RatingUndoSlot } from './rating-undo';
import RecallActions from './recall-actions';

type Props = {
  word: Word;
  label: ReactNode;
  reviewing?: boolean;
  busy: boolean;
  onRate: (remembered: boolean) => void;
};

// The parent keys the card by stage and word so opened hints do not follow the learner.
export default function VocabRecallCard({ word, label, reviewing = false, busy, onRate }: Props) {
  const panel = useId();
  const scrollRegion = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  const [meaning, setMeaning] = useState(false);

  function openAtTop() {
    if (scrollRegion.current) scrollRegion.current.scrollTop = 0;
  }

  return <>
    <div className="lesson-content vocab-card-content">
      {label}
      <div className="lesson-prompt vocab-card-prompt">
        <h1 lang="ja" className={Array.from(word.w).length > 6 ? 'app-jp-word long-word' : 'app-jp-word'}>{word.w}</h1>
        <div ref={scrollRegion} className="vocab-card-hints" role="region" aria-label="단어 힌트 내용" tabIndex={reading || meaning ? 0 : undefined}>
          <div aria-live="polite">
            <div id={panel + '-reading'} hidden={!reading}>
              {reading && <p lang="ja" className="lesson-kana">{displayedReading(word)}</p>}
            </div>
            <div id={panel + '-meaning'} hidden={!meaning}>
              {meaning && <>
                <p className="lesson-meaning">{displayedMeaning(word)}</p>
                {word.note && <p className="lesson-hint">{word.note}</p>}
              </>}
            </div>
          </div>
          {reviewing && meaning && <KanjiDetails text={word.w} />}
        </div>
      </div>
      <RatingUndoSlot reserve />
    </div>
    <div className="lesson-dock vocab-card-dock">
      <div className="card-hint-actions" role="group" aria-label="단어 힌트">
        <button type="button" aria-controls={panel + '-meaning'} aria-expanded={meaning} onClick={() => { if (!meaning) openAtTop(); setMeaning(!meaning); }}>
          뜻 {meaning ? '접기' : '보기'}
        </button>
        <button type="button" aria-controls={panel + '-reading'} aria-expanded={reading} onClick={() => { if (!reading) openAtTop(); setReading(!reading); }}>
          발음 {reading ? '접기' : '보기'}
        </button>
      </div>
      <RecallActions busy={busy} onRate={onRate} />
    </div>
  </>;
}
