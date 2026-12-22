export const UNIT_SIZE = 30;
export const STUDY_SIZES = [10, 20, 30, 50] as const;
export type StudySize = (typeof STUDY_SIZES)[number];
export function isStudySize(value: unknown): value is StudySize {
  return typeof value === 'number' && STUDY_SIZES.some(size => size === value);
}
