const SIGN_MAX_WIDTH_PX = 500;
const SIGN_MAX = 58;
const SIGN_MIN = 24;
const EM_PER_LETTER = 1;

export const nameSignSize = (text: string): number =>
  Math.max(SIGN_MIN, Math.min(SIGN_MAX, Math.floor(SIGN_MAX_WIDTH_PX / (Array.from(text).length * EM_PER_LETTER))));

export const barHeightOf = (year: number): number => Math.round(28 + Math.max(0, Math.min(1, (year - 1960) / 60)) * 72);
