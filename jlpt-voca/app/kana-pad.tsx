import { useState } from 'react';
import { toKatakana, type KanaEdit, type KanaScript } from '../lib/japanese';

const pages = [
  { label: 'あ–の', groups: ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの'] },
  { label: 'は–ん', groups: ['はひふへほ', 'まみむめも', 'や　ゆ　よ', 'らりるれろ', 'わ　を　ん'] },
];

const tools: Array<{ operation: KanaEdit; display: string; label: string }> = [
  { operation: { type: 'voice' }, display: '゛', label: '탁음 붙이기 또는 떼기' },
  { operation: { type: 'semiVoice' }, display: '゜', label: '반탁음 붙이기 또는 떼기' },
  { operation: { type: 'small' }, display: '小', label: '작은 가나로 바꾸기 또는 되돌리기' },
  { operation: { type: 'insert', text: 'ー' }, display: 'ー', label: '장음 기호' },
  { operation: { type: 'backspace' }, display: '⌫', label: '한 글자 지우기' },
];

export default function KanaPad({ onKey, disabled }: { onKey: (key: KanaEdit) => void; disabled: boolean }) {
  const [script, setScript] = useState<KanaScript>('hiragana');
  const [page, setPage] = useState(0);
  const show = (value: string) => script === 'hiragana' ? value : toKatakana(value);
  return <div className="kana-pad" aria-label="앱 가나 키보드">
    <div className="kana-pad-settings">
      <div className="kana-segment" aria-label="문자 종류" role="group">
        <button type="button" aria-pressed={script === 'hiragana'} disabled={disabled} onClick={() => setScript('hiragana')}>히라가나</button>
        <button type="button" aria-pressed={script === 'katakana'} disabled={disabled} onClick={() => setScript('katakana')}>가타카나</button>
      </div>
      <div className="kana-segment kana-page" aria-label="가나 줄 선택" role="group">
        {pages.map(({ label }, index) => <button key={label} lang="ja" type="button" aria-pressed={page === index}
          disabled={disabled} onClick={() => setPage(index)}>{show(label)}</button>)}
      </div>
    </div>
    <div className="kana-keys" aria-label="가나 글자" role="group" lang="ja">
      {pages[page].groups.flatMap((group, row) => Array.from(group, (base, column) => base === '　'
        ? <span key={`${row}-${column}`} aria-hidden="true" />
        : <button key={base} data-kana={show(base)} disabled={disabled} type="button" onClick={() => onKey({ type: 'insert', text: show(base) })}>{show(base)}</button>))}
    </div>
    <div className="kana-edit-tools" role="group" aria-label="가나 편집">
      {tools.map(({ operation, display, label }) => <button key={label} aria-label={label} disabled={disabled} type="button" onClick={() => onKey(operation)}>{display}</button>)}
    </div>
  </div>;
}
