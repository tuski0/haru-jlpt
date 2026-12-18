import { toKatakana, type KanaScript } from './japanese.ts';

export type FlickDirection = 'tap' | 'left' | 'up' | 'right' | 'down';
export const flickDirections: readonly FlickDirection[] = ['tap', 'left', 'up', 'right', 'down'];
export const flickKeys = {
  あ: ['あ', 'い', 'う', 'え', 'お'], か: ['か', 'き', 'く', 'け', 'こ'], さ: ['さ', 'し', 'す', 'せ', 'そ'],
  た: ['た', 'ち', 'つ', 'て', 'と'], な: ['な', 'に', 'ぬ', 'ね', 'の'], は: ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ま: ['ま', 'み', 'む', 'め', 'も'], や: ['や', '', 'ゆ', '', 'よ'], ら: ['ら', 'り', 'る', 'れ', 'ろ'],
  わ: ['わ', 'を', 'ん', 'ー', ''],
} as const;
export type FlickKey = keyof typeof flickKeys;
export function flickDirection(dx: number, dy: number): FlickDirection {
  if (Math.hypot(dx, dy) < 14) return 'tap';
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
}
export function flickGlyph(key: FlickKey, direction: FlickDirection, script: KanaScript): string {
  const glyph = flickKeys[key][flickDirections.indexOf(direction)];
  return script === 'katakana' ? toKatakana(glyph) : glyph;
}
