import { emptyProgress } from './progress';
import type { DailyProgress } from './daily';
import type { Level } from './vocabulary';

export const localProgressKey = 'haru-jlpt-train-local-v1';
export function readLocalProgress(level: Level): DailyProgress {
  const text = window.localStorage.getItem(`${localProgressKey}:${level}`);
  if (!text) return emptyProgress();
  const saved = JSON.parse(text);
  if (!saved || saved.version !== 1 || !saved.state || typeof saved.state !== 'object') {
    throw new Error('저장된 기록 형식이 올바르지 않습니다.');
  }
  return { ...emptyProgress(), ...saved.state };
}
export function writeLocalProgress(level: Level, state: DailyProgress) {
  window.localStorage.setItem(`${localProgressKey}:${level}`, JSON.stringify({ version: 1, state }));
}
