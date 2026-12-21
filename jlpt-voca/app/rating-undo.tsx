import { createContext, useContext } from 'react';
import styles from './rating-undo.module.css';

export const RATING_UNDO_MS = 8_000;
export type Rating = { word: string; known: boolean };
type Control = Rating & { disabled: boolean; onUndo: () => void };
export const RatingUndoContext = createContext<Control | null>(null);

// On flashcards the row is reserved even before the first rating. Revealing,
// expiring, or replacing it never moves the word or the four main controls.
export function RatingUndoSlot({ reserve = false }: { reserve?: boolean }) {
  const control = useContext(RatingUndoContext);
  if (!reserve && !control) return null;
  return <div className={styles.slot} data-reserved={reserve} role="group" aria-label="직전 단어 판정">
    <span role="status" className={styles.status}>{control &&
      <><b lang="ja">{control.word}</b> · {control.known ? '아는 단어' : '모르는 단어'}</>}</span>
    {control && <button type="button" disabled={control.disabled} onClick={control.onUndo} className={styles.action}>실행 취소</button>}
  </div>;
}
