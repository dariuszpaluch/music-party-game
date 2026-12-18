/** `word` is matched by name parts, plural included. `match` replaces that for a word that only an exact text shows. */
export type OldWord = { word: string; ticket?: string; match?: RegExp };

/**
 * `words` may stay in the files that `files` matches (default: all files). With `text` (a global RegExp), only the
 * text it matches may hold them. Without `words`, it is every old word.
 */
export type Exception = { words?: readonly string[]; files?: RegExp; text?: RegExp };

/** Old words that are not renamed yet: allowed anywhere, or only in the paths that the RegExp matches. */
export type NotRenamedYet = Partial<Record<string, 'anywhere' | RegExp>>;

export type NameRules = {
  oldWords: readonly OldWord[];
  exceptions: readonly Exception[];
  notRenamedYet: NotRenamedYet;
};

export type SourceFile = { path: string; text: string };

/** `line` 0 is the path of the file. */
export type OldWordUse = { path: string; line: number; word: string; ticket?: string; text: string };

type Line = { raw: string; parts: string };

const lineOf = (raw: string): Line => ({
  raw,
  parts: raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[-_\s]+/g, ' ')
    .replace(/[^A-Za-z0-9 ]+/g, ' | ')
    .toLowerCase(),
});

const partsPattern = (word: string, flags = ''): RegExp =>
  new RegExp(`(?<![a-z0-9])${lineOf(word).parts.trim()}(?:s|es)?(?![a-z0-9])`, flags);

const matcherOf = ({ word, match }: OldWord, oldWords: readonly OldWord[]): ((line: Line) => boolean) => {
  if (match) {
    return ({ raw }) => match.test(raw);
  }

  const pattern = partsPattern(word);
  // The text of a longer old word that holds this one is that word only: `trackId` is "track id", not also "track".
  const longer = oldWords
    .filter((other) => !other.match && other.word !== word && pattern.test(lineOf(other.word).parts))
    .map((other) => partsPattern(other.word, 'g'));

  return ({ parts }) => pattern.test(longer.reduce((rest, other) => rest.replace(other, ' '), parts));
};

const isAllowedPath = (allowed: 'anywhere' | RegExp | undefined, path: string): boolean =>
  allowed === 'anywhere' || (allowed instanceof RegExp && allowed.test(path));

const exceptionsFor = (rules: NameRules, word: string, path: string): Exception[] =>
  rules.exceptions.filter(({ words, files }) => (!words || words.includes(word)) && (!files || files.test(path)));

const withoutExceptions = (raw: string, exceptions: Exception[]): Line =>
  lineOf(exceptions.reduce((rest, { text }) => (text ? rest.replace(text, ' ') : rest), raw));

/** Finds the uses of old words in file paths and file texts. A `match` RegExp must not have the `g` flag. */
export const findOldWords = (files: readonly SourceFile[], rules: NameRules): OldWordUse[] => {
  const matchers = rules.oldWords.map((oldWord) => ({ oldWord, isIn: matcherOf(oldWord, rules.oldWords) }));

  return files.flatMap(({ path, text }) => {
    const lines = [path, ...text.split('\n')].map(lineOf);

    return matchers.flatMap(({ oldWord: { word, ticket }, isIn }) => {
      const exceptions = exceptionsFor(rules, word, path);

      if (isAllowedPath(rules.notRenamedYet[word], path) || exceptions.some((exception) => !exception.text)) {
        return [];
      }

      return lines.flatMap((line, index) =>
        isIn(line) && isIn(withoutExceptions(line.raw, exceptions))
          ? [{ path, line: index, word, ...(ticket ? { ticket } : {}), text: line.raw.trim() }]
          : [],
      );
    });
  });
};
