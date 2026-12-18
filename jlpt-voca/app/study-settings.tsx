import { createContext, useContext, useRef } from 'react';
import { isStudySize, STUDY_SIZES, type StudySize } from '../lib/study-size';
import { RailIcon } from './rail-design';

export type StudyPreferences = { dailySize: StudySize; testSize: StudySize; kanjiSize: StudySize; appKana: boolean; romaji: boolean };
export const defaults: StudyPreferences = { dailySize: 10, testSize: 10, kanjiSize: 10, appKana: false, romaji: true };
export const StudySettings = createContext<{
  prefs: StudyPreferences;
  change: <K extends keyof StudyPreferences>(key: K, value: StudyPreferences[K]) => void;
}>({ prefs: defaults, change: () => {} });
export const useStudySettings = () => useContext(StudySettings);

export function parsePreferences(raw: string | null): StudyPreferences {
  if (!raw) return defaults;
  const saved = JSON.parse(raw);
  if (!saved || typeof saved !== 'object') return defaults;
  return {
    dailySize: isStudySize(saved.dailySize) ? saved.dailySize : defaults.dailySize,
    testSize: isStudySize(saved.testSize) ? saved.testSize : defaults.testSize,
    kanjiSize: isStudySize(saved.kanjiSize) ? saved.kanjiSize : defaults.kanjiSize,
    appKana: typeof saved.appKana === 'boolean' ? saved.appKana : defaults.appKana,
    romaji: typeof saved.romaji === 'boolean' ? saved.romaji : defaults.romaji,
  };
}

export function SettingsButton({ busy, local }: { busy: boolean; local: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { prefs, change } = useStudySettings();
  return <>
    <button className="settings-trigger" type="button" aria-label="설정" title="설정" disabled={busy}
      onClick={() => ref.current?.showModal()}><RailIcon name="settings" /></button>
    <dialog ref={ref} className="input-settings" aria-labelledby="input-settings-title"
      onClick={event => { if (event.target === event.currentTarget) ref.current?.close(); }}>
      <section>
        <div className="settings-heading">
          <div><p>하루 단어</p><h2 id="input-settings-title">학습 설정</h2></div>
          <button type="button" className="settings-trigger" aria-label="설정 닫기" onClick={() => ref.current?.close()}><RailIcon name="close" /></button>
        </div>
        <div className="settings-sizes">
          <h3>학습 분량</h3>
          <fieldset className="choice-field"><legend>오늘의 학습 · 새 단어</legend>
            <div className="choice-grid compact">{STUDY_SIZES.map(size => <button type="button" key={size}
              aria-pressed={prefs.dailySize === size} onClick={() => change('dailySize', size)}>{size}개</button>)}</div>
          </fieldset>
          <fieldset className="choice-field"><legend>타이핑 테스트 · 다른 범위 문항 수</legend>
            <div className="choice-grid compact">{STUDY_SIZES.map(size => <button type="button" key={size}
              aria-pressed={prefs.testSize === size} onClick={() => change('testSize', size)}>{size}문항</button>)}</div>
          </fieldset>
          <fieldset className="choice-field"><legend>한자 학습 · 한 회차 분량</legend>
            <div className="choice-grid compact">{STUDY_SIZES.map(size => <button type="button" key={size}
              aria-pressed={prefs.kanjiSize === size} onClick={() => change('kanjiSize', size)}>{size}자</button>)}</div>
          </fieldset>
          <p>단어와 테스트는 새 회차부터, 한자는 마지막으로 본 글자를 기준으로 적용돼요.</p>
        </div>
        <h3>일본어 입력</h3>
        <label className="settings-option">
          <span><b>앱 일본어 키보드</b><small>답안 아래에 3×4 플릭 키보드를 표시해요. 문자를 누르거나 네 방향으로 밀어 입력해요.</small></span>
          <input type="checkbox" role="switch" checked={prefs.appKana} onChange={event => change('appKana', event.target.checked)} />
        </label>
        <label className="settings-option">
          <span><b>영문 → 가나 자동 변환</b><small>영문으로 입력하면, 예를 들어 au가 あう로 바뀌어요.</small></span>
          <input type="checkbox" role="switch" checked={prefs.romaji} onChange={event => change('romaji', event.target.checked)} />
        </label>
        <p className="settings-note">가나를 입력하면 한자 후보를 선택할 수 있어요. 기기의 일본어 키보드로 직접 입력해도 돼요.{local && ' 이 설정은 이 브라우저에 저장돼요.'}</p>
      </section>
    </dialog>
  </>;
}
