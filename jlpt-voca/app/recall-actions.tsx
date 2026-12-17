import { localDay, nextRecall, type DailyCard } from '../lib/spacing';

type Props = {
  card?: DailyCard;
  busy: boolean;
  onRate: (remembered: boolean) => void;
  graded?: boolean;
};

// Feedback already saved the objective result and the corresponding default
// date. Only the opposite choice reschedules; neither changes the quiz score.
export default function RecallActions({ card, busy, onRate, graded }: Props) {
  const day = localDay();
  return <div className="lesson-actions recall-actions" role="group" aria-label="다음 복습일 선택">
    {[false, true].map(remembered => {
      const saved = graded !== undefined && graded === remembered && card;
      const { due } = saved || nextRecall(card, day, remembered);
      const days = Math.round((Date.parse(due) - Date.parse(day)) / 86_400_000);
      const label = days === 1 ? '내일' : days > 1 ? `${days}일 뒤` : '오늘';
      return <button type="button" key={String(remembered)} disabled={busy}
        className={(graded ?? true) === remembered ? 'app-primary' : 'app-secondary'}
        onClick={() => onRate(remembered)}>
        <span>{remembered ? '기억했어요' : '아직 모르겠어요'}</span>
        <small>{label} · <time dateTime={due}>{Number(due.slice(5, 7))}/{Number(due.slice(8))}</time></small>
      </button>;
    })}
  </div>;
}
