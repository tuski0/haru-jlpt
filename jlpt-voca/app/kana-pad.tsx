import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { flickDirection, flickDirections, flickGlyph, type FlickDirection, type FlickKey } from '../lib/flick';
import type { KanaEdit, KanaScript } from '../lib/japanese';

type Gesture = { key: FlickKey; pointer: number; x: number; y: number; cx: number; cy: number };
const layout = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'voice', 'わ', 'delete'] as const;
const arrows: Record<string, FlickDirection | undefined> = {
  ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down',
};

export default function KanaPad({ onKey, disabled }: { onKey: (key: KanaEdit) => void; disabled: boolean }) {
  const [script, setScript] = useState<KanaScript>('hiragana');
  const [active, setActive] = useState<{ key: FlickKey; direction: FlickDirection; cx: number; cy: number }>();
  const gesture = useRef<Gesture>(undefined);
  const output = (key: FlickKey, direction: FlickDirection) => {
    const text = flickGlyph(key, direction, script);
    if (text && !disabled) onKey({ type: 'insert', text });
  };
  function start(event: PointerEvent<HTMLButtonElement>, key: FlickKey) {
    if (disabled || gesture.current || event.button !== 0) return;
    event.preventDefault();
    const button = event.currentTarget;
    button.setPointerCapture(event.pointerId);
    const cx = button.offsetLeft + button.offsetWidth / 2;
    const cy = button.offsetTop + button.offsetHeight / 2;
    gesture.current = { key, pointer: event.pointerId, x: event.clientX, y: event.clientY, cx, cy };
    setActive({ key, direction: 'tap', cx, cy });
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const from = gesture.current;
    if (from?.pointer !== event.pointerId) return;
    const direction = flickDirection(event.clientX - from.x, event.clientY - from.y);
    setActive(prev => prev?.direction === direction ? prev : { key: from.key, direction, cx: from.cx, cy: from.cy });
  }
  function release(event: PointerEvent<HTMLButtonElement>, insert: boolean) {
    const from = gesture.current;
    if (from?.pointer !== event.pointerId) return;
    gesture.current = undefined;
    setActive(undefined);
    if (insert) output(from.key, flickDirection(event.clientX - from.x, event.clientY - from.y));
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, key: FlickKey) {
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    output(key, direction);
  }
  return <div className="kana-pad flick-pad" aria-label="앱 3×4 플릭 키보드">
    <div className="kana-pad-settings">
      <div className="kana-segment" aria-label="문자 종류" role="group">
        <button type="button" aria-pressed={script === 'hiragana'} disabled={disabled} onClick={() => setScript('hiragana')}>히라가나</button>
        <button type="button" aria-pressed={script === 'katakana'} disabled={disabled} onClick={() => setScript('katakana')}>가타카나</button>
      </div>
      <div className="kana-segment" aria-label="가나 편집" role="group">
        <button type="button" disabled={disabled} aria-label="작은 가나로 바꾸기 또는 되돌리기" onClick={() => onKey({ type: 'small' })}>小</button>
        <button type="button" disabled={disabled} aria-label="반탁음 붙이기 또는 떼기" onClick={() => onKey({ type: 'semiVoice' })}>゜</button>
      </div>
    </div>
    <div className="kana-keys flick-keys" aria-label="12개 키" role="group" lang="ja">
      {layout.map(key => key === 'voice' || key === 'delete' ? <button key={key} type="button" disabled={disabled}
        aria-label={key === 'voice' ? '탁음 붙이기 또는 떼기' : '한 글자 지우기'}
        onClick={() => onKey({ type: key === 'voice' ? 'voice' : 'backspace' })}>{key === 'voice' ? '゛' : '⌫'}</button> :
        <button key={key} type="button" disabled={disabled} data-kana={flickGlyph(key, 'tap', script)}
          aria-label={flickDirections.map(direction => flickGlyph(key, direction, script)).filter(Boolean).join('、')}
          aria-describedby="flick-guide"
          onPointerDown={event => start(event, key)} onPointerMove={move}
          onPointerUp={event => release(event, true)} onPointerCancel={event => release(event, false)}
          onLostPointerCapture={event => release(event, false)}
          onKeyDown={event => keyboard(event, key)} onClick={event => { if (event.detail === 0) output(key, 'tap'); }}>
          {flickGlyph(key, 'tap', script)}
        </button>)}
      {active && <span className="flick-directions" aria-hidden="true" style={{
        '--flick-x': `${active.cx}px`, '--flick-y': `${active.cy}px`,
      } as CSSProperties}>
        {flickDirections.map(direction => <span key={direction} className={`flick-${direction}`}
          data-chosen={direction === active.direction}>{flickGlyph(active.key, direction, script)}</span>)}
      </span>}
    </div>
    <span id="flick-guide" className="visually-hidden">짧게 누르거나 위·아래·왼쪽·오른쪽으로 미세요. 키보드에서는 방향키도 쓸 수 있어요.</span>
  </div>;
}
