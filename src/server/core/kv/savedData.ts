import { STEAL_MS } from '../../../shared/game';

type Path = string;

/**
 * `key`: the path of an old key, renamed to `to`. A `to` with one dot (`a.b`) moves the value to key `b` of the object
 * `a` next to it; `a` is made when it is missing. `value`: the path of a string; the value `from` becomes `to`. A path
 * is a dot path into the document. `*` is every item of an array or every value of an object. `**` is the container
 * there and every container under it, so `**.trackId` is the key at every depth. `missing`: the path of a key that an
 * old save can lack; an object there without the key gets `value`.
 */
export type Rename =
  | { key: Path; to: string }
  | { value: Path; from: string; to: string }
  | { missing: Path; value: string | number | null };

export type DocumentRenames = {
  /** The kv key the document had before. It is read when the document has no value under its own key. */
  formerKey?: string;
  /**
   * Paths of copies of the document inside it. Each rename applies there too. A step must not rename a key of these
   * paths: later steps then do not find the copies.
   */
  copies?: Path[];
  /** One step per rename, oldest first. Never change a step: add a new one. */
  steps: Rename[][];
};

type Container = Record<string, unknown> | unknown[];

/**
 * The renames of each kv document. A document is saved with the number of its steps, so the reader applies only the
 * steps that came after the save.
 */
export const SAVED_RENAMES = {
  game: {
    copies: ['undo.*.snapshot'],
    steps: [
      [{ key: 'table.editions', to: 'collections' }],
      [
        { key: 'players.*.token', to: 'playerKey' },
        { key: 'removed.*.token', to: 'playerKey' },
        { key: 'table.pending', to: 'turnSkip' },
      ],
      [{ value: 'table.turn.step', from: 'guessing', to: 'placing' }],
      [
        { value: 'table.turn.clock.name', from: 'title', to: 'answerStep' },
        { key: 'settings.times.titleVoice', to: 'answerVoice' },
        { key: 'settings.times.titleType', to: 'answerType' },
      ],
      [{ key: 'table.discard', to: 'droppedCards' }],
      [
        { value: 'undo.*.move', from: 'answer', to: 'verdict' },
        { value: 'undo.*.move', from: 'disable', to: 'omit-song' },
        { value: 'undo.*.move', from: 'repeat', to: 'repeat-turn' },
        { value: 'table.turn.clock.name', from: 'autoNext', to: 'autoAdvance' },
        { key: 'table.turn.autoNextStopped', to: 'autoAdvanceStopped' },
        { key: 'settings.times.autoNext', to: 'autoAdvance' },
      ],
      [
        { key: 'table.turn.gap', to: 'position' },
        { key: 'table.turn.steals.*.gap', to: 'position' },
      ],
      [
        { key: '**.trackId', to: 'spotifyId' },
        { value: 'table.turn.problem', from: 'track-unavailable', to: 'song-unavailable' },
      ],
      [
        { key: 'table.turn.selected', to: 'selection' },
        { value: 'table.turn.clock.name', from: 'gapPick', to: 'selection' },
        { key: 'settings.times.gapPick', to: 'selection' },
        { value: 'undo.*.move', from: 'lock-in', to: 'answer' },
      ],
      [
        { key: 'table.turn.thief.picking', to: 'selecting' },
        { value: 'table.turn.clock.name', from: 'thiefPick', to: 'thiefSelection' },
        { key: 'settings.times.thiefPick', to: 'thiefSelection' },
      ],
      [
        { key: 'table.turn.stealEndsAt', to: 'stealWindow.endsAt' },
        { key: 'table.turn.stealRemaining', to: 'stealWindow.leftMs' },
        { key: 'table.turn.stealMs', to: 'stealWindow.ms' },
        { missing: 'table.turn.stealWindow.endsAt', value: null },
        { missing: 'table.turn.stealWindow.leftMs', value: null },
        { missing: 'table.turn.stealWindow.ms', value: STEAL_MS },
      ],
    ],
  },
  collections: { formerKey: 'decks', steps: [] },
  songEdits: { steps: [] },
  switchedOffSongs: { formerKey: 'disabledSongs', steps: [] },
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

const moveInto = (node: Record<string, unknown>, from: string, to: string): Container => {
  const [object, key, ...deeper] = to.split('.');

  if (deeper.length > 0) {
    throw new Error(`cannot rename ${from} to ${to}: a \`to\` may have only one dot`);
  }

  const { [from]: value, ...rest } = node;
  const target = node[object] ?? {};

  if (!isContainer(target) || Array.isArray(target)) {
    throw new Error(`cannot rename ${from} to ${to}: ${object} is not an object`);
  }

  if (key in target) {
    throw new Error(`cannot rename ${from} to ${to}: ${to} is already there`);
  }

  return { ...rest, [object]: { ...target, [key]: value } };
};

const renameKey = (node: Container, from: string, to: string): Container => {
  if (Array.isArray(node) || !(from in node)) {
    return node;
  }

  if (to.includes('.')) {
    return moveInto(node, from, to);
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

  if (segment === '**') {
    const here = changeAt(node, rest.join('.'), change);

    return isContainer(here) ? mapEntries(here, '*', (child) => changeAt(child, path, change)) : here;
  }

  return rest.length === 0
    ? change(node, segment)
    : mapEntries(node, segment, (child) => changeAt(child, rest.join('.'), change));
};

const fillKey = (node: Container, key: string, value: unknown): Container =>
  Array.isArray(node) || key in node ? node : { ...node, [key]: value };

const applyRename = (document: unknown, rename: Rename): unknown => {
  if ('missing' in rename) {
    return changeAt(document, rename.missing, (parent, last) => fillKey(parent, last, rename.value));
  }

  if ('key' in rename) {
    return changeAt(document, rename.key, (parent, last) => renameKey(parent, last, rename.to));
  }

  return changeAt(document, rename.value, (parent, last) =>
    mapEntries(parent, last, (item) => (item === rename.from ? rename.to : item)),
  );
};

const applyWithCopies =
  (copies: Path[]) =>
  (document: unknown, rename: Rename): unknown =>
    copies.reduce(
      (current, copy) =>
        changeAt(current, copy, (parent, last) => mapEntries(parent, last, (inner) => applyRename(inner, rename))),
      applyRename(document, rename),
    );

const isEnvelope = (raw: unknown): raw is { dataVersion: unknown; data: unknown } =>
  isContainer(raw) && !Array.isArray(raw) && Object.keys(raw).length === 2 && 'dataVersion' in raw && 'data' in raw;

const versionOf = (dataVersion: unknown, renames: DocumentRenames): number => {
  const last = renames.steps.length;

  if (typeof dataVersion !== 'number' || !Number.isInteger(dataVersion) || dataVersion < 0 || dataVersion > last) {
    throw new Error(`dataVersion ${String(dataVersion)} is not a whole number from 0 to ${last}`);
  }

  return dataVersion;
};

/**
 * Gives the stored value in the current shape. A value without a version gets every step. Throws for a version that
 * is not from 0 to the number of steps, and for a rename onto a key that is already there.
 */
export const readSavedData = (raw: unknown, renames: DocumentRenames): unknown => {
  const { version, data } = isEnvelope(raw)
    ? { version: versionOf(raw.dataVersion, renames), data: raw.data }
    : { version: 0, data: raw };

  return renames.steps
    .slice(version)
    .flat()
    .reduce(applyWithCopies(renames.copies ?? []), data);
};

/** The value to store. A document with no steps is stored as it is. */
export const toSavedData = (value: unknown, renames: DocumentRenames): unknown =>
  renames.steps.length === 0 ? value : { dataVersion: renames.steps.length, data: value };
