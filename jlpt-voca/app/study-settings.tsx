import { createContext, useContext, useRef } from 'react';
import { isStudySize, type StudySize } from '../lib/study-size';
import { RailIcon } from './rail-design';

export type StudyPreferences = { dailySize: StudySize; appKana: boolean; romaji: boolean };
export const defaults: StudyPreferences = { dailySize: 10, appKana: false, romaji: true };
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
          <div><p>하루 단어 설정</p><h2 id="input-settings-title">일본어 입력</h2></div>
          <button type="button" className="settings-trigger" aria-label="설정 닫기" onClick={() => ref.current?.close()}><RailIcon name="close" /></button>
        </div>
        <label className="settings-option">
          <span><b>앱 일본어 키보드</b><small>읽기 답안 아래에 가나 키보드를 바로 표시해요.</small></span>
          <input type="checkbox" role="switch" checked={prefs.appKana} onChange={event => change('appKana', event.target.checked)} />
        </label>
        <label className="settings-option">
          <span><b>영문 → 가나 자동 변환</b><small>영문으로 입력하면, 예를 들어 au가 あう로 바뀌어요.</small></span>
          <input type="checkbox" role="switch" checked={prefs.romaji} onChange={event => change('romaji', event.target.checked)} />
        </label>
        <p className="settings-note">한자 표기는 기기의 일본어 키보드를 사용해요.{local && ' 이 설정은 이 브라우저에 저장돼요.'}</p>
      </section>
    </dialog>
  </>;
}
