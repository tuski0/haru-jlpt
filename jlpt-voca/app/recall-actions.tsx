type Props = {
  busy: boolean;
  onRate: (remembered: boolean) => void;
};

export default function RecallActions({ busy, onRate }: Props) {
  return <div className="lesson-actions recall-actions" role="group" aria-label="단어 분류">
    <button type="button" disabled={busy} className="app-secondary" onClick={() => onRate(false)}>모르는 단어</button>
    <button type="button" disabled={busy} className="app-primary" onClick={() => onRate(true)}>아는 단어</button>
  </div>;
}
