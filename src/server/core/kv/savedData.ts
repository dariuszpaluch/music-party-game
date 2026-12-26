type Path = string;

/**
 * `key`: the path of an old key, renamed to `to`. `value`: the path of a string; the value `from` becomes `to`. A path
 * is a dot path into the document. `*` is every item of an array or every value of an object.
 */
export type Rename = { key: Path; to: string } | { value: Path; from: string; to: string };

export type DocumentRenames = {
  /** The kv key the document had before. It is read when the document has no value under its own key. */
  formerKey?: string;
  /**
   * Only for a document that an update may reset. The oldest version that this build reads. `KvDocument` starts from
   * the defaults when the stored value is older, or does not fit for another reason. Raise it by 1 with each change of
   * the types that an old value does not fit. A new field with a default in the schema fits: keep the number then.
   */
  oldestVersion?: number;
  /** One step per rename, oldest first. Never change a step: add a new one. */
  steps: Rename[][];
};

type Container = Record<string, unknown> | unknown[];

/**
 * The renames of each kv document. A document is saved with its version (`oldestVersion`, else 0, plus the number of its
 * steps), so the reader applies only the steps that came after the save.
 */
export const SAVED_RENAMES = {
  game: {
    oldestVersion: 12,
    // The Host can no longer repeat a Turn. Its undo step in a saved game shows as a Skip.
    steps: [[{ value: 'undo.*.move', from: 'repeat-turn', to: 'skip' }]],
  },
  collections: { formerKey: 'decks', steps: [] },
  songEdits: { steps: [] },
  playHistory: { oldestVersion: 0, steps: [] },
  switchedOffSongs: { formerKey: 'disabledSongs', steps: [] },
  yearCheck: { oldestVersion: 0, steps: [] },
  years: {
    steps: [
      [
        { key: '*.csvYear', to: 'collectionYear' },
        { key: '*.mbYear', to: 'originalYear' },
        { value: '*.reason', from: 'later-than-csv', to: 'later-than-collection' },
      ],
    ],
  },
  music: {
    steps: [
      [
        { key: 'volume', to: 'revealVolume' },
        { key: 'guessVolume', to: 'quietVolume' },
      ],
    ],
  },
  'spotify-auth': { steps: [] },
} satisfies Record<string, DocumentRenames>;

/** The kv key of each document. A new document needs a row in `SAVED_RENAMES`. */
export type KvDocumentKey = keyof typeof SAVED_RENAMES;

const isContainer = (node: unknown): node is Container => typeof node === 'object' && node !== null;

const mapEntries = (node: Container, segment: string, change: (item: unknown) => unknown): Container => {
  const isHit = (key: string): boolean => segment === '*' || key === segment;

  return Array.isArray(node)
    ? node.map((item, index) => (isHit(String(index)) ? change(item) : item))
    : Object.fromEntries(Object.entries(node).map(([key, item]) => [key, isHit(key) ? change(item) : item]));
};

const renameKey = (node: Container, from: string, to: string): Container => {
  if (Array.isArray(node) || !(from in node)) {
    return node;
  }

  if (to in node) {
    throw new Error(`cannot rename ${from} to ${to}: ${to} is already there`);
  }

  return Object.fromEntries(Object.entries(node).map(([key, item]) => [key === from ? to : key, item]));
};

const changeAt = (node: unknown, path: Path, change: (parent: Container, last: string) => Container): unknown => {
  const [segment = '', ...rest] = path.split('.');

  if (!isContainer(node)) {
    return node;
  }

  return rest.length === 0
    ? change(node, segment)
    : mapEntries(node, segment, (child) => changeAt(child, rest.join('.'), change));
};

const applyRename = (document: unknown, rename: Rename): unknown => {
  if ('key' in rename) {
    return changeAt(document, rename.key, (parent, last) => renameKey(parent, last, rename.to));
  }

  return changeAt(document, rename.value, (parent, last) =>
    mapEntries(parent, last, (item) => (item === rename.from ? rename.to : item)),
  );
};

const isEnvelope = (raw: unknown): raw is { dataVersion: unknown; data: unknown } =>
  isContainer(raw) && !Array.isArray(raw) && Object.keys(raw).length === 2 && 'dataVersion' in raw && 'data' in raw;

const currentVersion = ({ oldestVersion = 0, steps }: DocumentRenames): number => oldestVersion + steps.length;

const checkVersion = (dataVersion: unknown, renames: DocumentRenames): number => {
  const { oldestVersion = 0 } = renames;
  const last = currentVersion(renames);

  if (
    typeof dataVersion !== 'number' ||
    !Number.isInteger(dataVersion) ||
    dataVersion < oldestVersion ||
    dataVersion > last
  ) {
    throw new Error(`dataVersion ${String(dataVersion)} is not a whole number from ${oldestVersion} to ${last}`);
  }

  return dataVersion;
};

/**
 * Gives the stored value in the current shape. A value without a version has the version 0. Throws for a version that
 * is not from `oldestVersion` to the current one, and for a rename onto a key that is already there.
 */
export const readSavedData = (raw: unknown, renames: DocumentRenames): unknown => {
  const { dataVersion, data } = isEnvelope(raw) ? raw : { dataVersion: 0, data: raw };
  const version = checkVersion(dataVersion, renames);

  return renames.steps
    .slice(version - (renames.oldestVersion ?? 0))
    .flat()
    .reduce(applyRename, data);
};

/** The value to store. A document of version 0 is stored as it is. */
export const toSavedData = (value: unknown, renames: DocumentRenames): unknown => {
  const dataVersion = currentVersion(renames);

  return dataVersion === 0 ? value : { dataVersion, data: value };
};
