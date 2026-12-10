import { NAME_MAX_LENGTH } from '../../shared/game';

/**
 * Shapes a typed name as the server wants it: no leading spaces, a capital first letter, at most 10 characters.
 * @param typed - What the input holds.
 * @returns the name to keep in the input.
 */
export const shapeName = (typed: string): string => {
  const chars = [...typed.trimStart()].slice(0, NAME_MAX_LENGTH);
  if (!chars.length) return '';
  return [chars[0].toLocaleUpperCase('pl'), ...chars.slice(1)].join('');
};
