export default function SpellingChoices({ forms, plainKana, disabled, select }: {
  forms: readonly string[]; plainKana?: string; disabled?: boolean; select: (form: string) => void;
}) {
  if (!forms.length && !plainKana) return null;
  return <div className="spelling-choices" role="group" aria-label="일본어 표기 변환 후보">
    {forms.map(form => <button key={form} type="button" lang="ja" disabled={disabled}
      onPointerDown={event => event.preventDefault()} onClick={() => select(form)}>{form}</button>)}
    {plainKana && <button type="button" className="keep-kana" disabled={disabled}
      onPointerDown={event => event.preventDefault()} onClick={() => select(plainKana)}>가나 그대로</button>}
  </div>;
}
