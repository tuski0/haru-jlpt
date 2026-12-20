import { useId, useState } from 'react';
import type { Word } from '../lib/vocabulary';
import KanjiDetails from './kanji-details';

// The parent keys this prompt by card and stage; no hint follows the learner to the next card.
export default function VocabCardPrompt({ word, reviewing = false }: { word: Word; reviewing?: boolean }) {
  const panel = useId();
  const [reading, setReading] = useState(false);
  const [meaning, setMeaning] = useState(false);

  return <div className="lesson-prompt">
    <h1 lang="ja" className={Array.from(word.w).length > 6 ? 'app-jp-word long-word' : 'app-jp-word'}>{word.w}</h1>
    <div className="card-hint-actions" role="group" aria-label="단어 힌트">
      <button type="button" aria-controls={panel + '-reading'} aria-expanded={reading} onClick={() => setReading(value => !value)}>
        읽기 {reading ? '접기' : '보기'}
      </button>
      <button type="button" aria-controls={panel + '-meaning'} aria-expanded={meaning} onClick={() => setMeaning(value => !value)}>
        뜻 {meaning ? '접기' : '보기'}
      </button>
    </div>
    <div aria-live="polite">
      <div id={panel + '-reading'} hidden={!reading}>
        {reading && <p lang="ja" className="lesson-kana">{word.r}</p>}
      </div>
      <div id={panel + '-meaning'} hidden={!meaning}>
        {meaning && <>
          <p className="lesson-meaning">{word.ko}</p>
          {word.note && <p className="lesson-hint">{word.note}</p>}
        </>}
      </div>
    </div>
    {reviewing && meaning && <KanjiDetails text={word.w} />}
  </div>;
}
