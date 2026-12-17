type Props = {
  busy: boolean;
  onRate: (remembered: boolean) => void;
};

export default function RecallActions({ busy, onRate }: Props) {
  return <div className="lesson-actions recall-actions" role="group" aria-label="기억 여부">
    <button type="button" disabled={busy} className="app-secondary" onClick={() => onRate(false)}>아직 모르겠어요</button>
    <button type="button" disabled={busy} className="app-primary" onClick={() => onRate(true)}>기억했어요</button>
  </div>;
}
