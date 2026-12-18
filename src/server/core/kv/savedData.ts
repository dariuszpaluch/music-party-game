/** A dot path into a document. `*` is every item of an array or every value of an object. */
type Path = string;

/** `key`: the path of an old key, renamed to `to`. `value`: the path of a string; the value `from` becomes `to`. */
export type Rename = { key: Path; to: string } | { value: Path; from: string; to: string };

export type DocumentRenames = {
  /** The kv key the document had before. It is read when the document has no value under its own key. */
  formerKey?: string;
  /** Paths of copies of the document inside it. Each rename applies there too. */
  copies?: Path[];
  /** One step per rename, oldest first. Never change a step: add a new one. */
  steps: Rename[][];
};

type Container = Record<string, unknown> | unknown[];

const NO_RENAMES: DocumentRenames = { steps: [] };

/**
 * The renames of each kv document. A document is saved with the number of its steps, so the reader applies only the
 * steps that came after the save.
 */
export const SAVED_RENAMES: Record<string, DocumentRenames> = {
  game: { copies: ['undo.*.snapshot'], steps: [] },
  decks: { steps: [] },
  songEdits: { steps: [] },
  disabledSongs: { steps: [] },
  years: { steps: [] },
  music: { steps: [] },
};

const isContainer = (node: unknown): node is Container => typeof node === 'object' && node !== null;

const mapEntries = (node: Container, segment: string, change: (item: unknown) => unknown): Container => {
  const isHit = (key: string): boolean => segment === '*' || key === segment;

  return Array.isArray(node)
    ? node.map((item, index) => (isHit(String(index)) ? change(item) : item))
    : Object.fromEntries(Object.entries(node).map(([key, item]) => [key, isHit(key) ? change(item) : item]));
};

const renameKey = (node: Container, from: string, to: string): Container =>
  Array.isArray(node)
    ? node
    : Object.fromEntries(Object.entries(node).map(([key, item]) => [key === from ? to : key, item]));

/** `change` gets each container that holds the last segment of `path`. */
const changeAt = (node: unknown, path: Path, change: (parent: Container, last: string) => Container): unknown => {
  const [segment = '', ...rest] = path.split('.');

  if (!isContainer(node)) {
    return node;
  }

  return rest.length === 0
    ? change(node, segment)
    : mapEntries(node, segment, (child) => changeAt(child, rest.join('.'), change));
};

const applyRename = (document: unknown, rename: Rename): unknown =>
  'key' in rename
    ? changeAt(document, rename.key, (parent, last) => renameKey(parent, last, rename.to))
    : changeAt(document, rename.value, (parent, last) =>
        mapEntries(parent, last, (item) => (item === rename.from ? rename.to : item)),
      );

const applyWithCopies =
  (copies: Path[]) =>
  (document: unknown, rename: Rename): unknown =>
    copies.reduce(
      (current, copy) =>
        changeAt(current, copy, (parent, last) => mapEntries(parent, last, (inner) => applyRename(inner, rename))),
      applyRename(document, rename),
    );

const isVersioned = (raw: unknown): raw is { dataVersion: number; data: unknown } =>
  isContainer(raw) &&
  !Array.isArray(raw) &&
  typeof raw.dataVersion === 'number' &&
  Object.keys(raw).length === 2 &&
  'data' in raw;

export const renamesOf = (key: string): DocumentRenames => SAVED_RENAMES[key] ?? NO_RENAMES;

/** Gives the stored value in the current shape. A value without a version gets every step. */
export const readSavedData = (raw: unknown, renames: DocumentRenames): unknown => {
  const { version, data } = isVersioned(raw) ? { version: raw.dataVersion, data: raw.data } : { version: 0, data: raw };

  return renames.steps
    .slice(version)
    .flat()
    .reduce(applyWithCopies(renames.copies ?? []), data);
};

/** The value to store. A document with no steps is stored as it is. */
export const toSavedData = (value: unknown, renames: DocumentRenames): unknown =>
  renames.steps.length === 0 ? value : { dataVersion: renames.steps.length, data: value };
