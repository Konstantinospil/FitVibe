import { listPassages } from "./legal.texts.js";

/**
 * The structure of a legal document: sections, paragraphs, lists and table rows (ADR-088).
 *
 * All languages have the same structure, so a change of the structure applies to all of
 * them. A new part starts empty in every language and waits there for its text.
 */
type Json = Record<string, unknown>;
export type LegalTexts<Language extends string = string> = Record<Language, Json>;

export type LegalNodeKind =
  | "title"
  | "heading"
  | "paragraph"
  | "section"
  | "list"
  | "item"
  | "table"
  | "head"
  | "row"
  | "cell"
  | "group"
  | "dialog"
  | "dialogText";
export const LEGAL_ADDABLE_KINDS = ["section", "paragraph", "list", "item", "row"] as const;
export type LegalAddableKind = (typeof LEGAL_ADDABLE_KINDS)[number];
export const LEGAL_MOVE_DIRECTIONS = ["up", "down"] as const;
export type LegalMoveDirection = (typeof LEGAL_MOVE_DIRECTIONS)[number];

export type LegalStructureChange =
  /** The new part goes directly after `path`. */
  | { action: "add"; path: string; kind: LegalAddableKind }
  | { action: "remove"; path: string }
  | { action: "move"; path: string; direction: LegalMoveDirection };

/** One part of a draft in one language, and what can be done with it. */
export interface LegalDraftNode {
  path: string;
  kind: LegalNodeKind;
  /** The text; only parts without parts of their own have one. */
  value?: string;
  children?: LegalDraftNode[];
  /** The kinds of parts that can be added directly after this one. */
  canAdd: LegalAddableKind[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
}

const TITLE = "title";
/** The dialog in which visitors choose their cookies. Its parts have a fixed place. */
const DIALOG = "dialog";
const DIALOG_PATTERN = /^dialog$/;
const TITLE_PATTERN = /^title$/;
const INTRO_PATTERN = /^intro\d*$/;
const SECTION_PATTERN = /^section\d+$/;
const HEADING_NUMBER = /^\s*\d+\.\s+/;

const isRecord = (value: unknown): value is Json =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isTable = (value: unknown): value is { headers: Json; rows: Json } =>
  isRecord(value) && isRecord(value.headers) && isRecord(value.rows);

const keysLike = (parent: Json, pattern: RegExp) =>
  Object.keys(parent).filter((key) => pattern.test(key));
const keyNumber = (key: string) => Number(key.replace(/\D/g, ""));

/**
 * The document in the order in which readers see it: title, introduction, sections. The
 * cookie dialog comes last; it is published with the cookie policy, but not shown in it.
 * `PublishedLegalDocument.tsx` shows the same keys.
 */
export function documentPart(content: Json): Json {
  const byNumber = (pattern: RegExp) =>
    keysLike(content, pattern).sort((a, b) => keyNumber(a) - keyNumber(b));
  return Object.fromEntries(
    [
      ...keysLike(content, TITLE_PATTERN),
      ...byNumber(INTRO_PATTERN),
      ...byNumber(SECTION_PATTERN),
      ...keysLike(content, DIALOG_PATTERN),
    ].map((key) => [key, content[key]]),
  );
}

/** The parts of both structures: those of `left` in their order, then what only `right` has. */
function mergeShapes(left: unknown, right: unknown): unknown {
  if (left === undefined || right === undefined) {
    return left ?? right;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return Array.from({ length: Math.max(left.length, right.length) }, (_, index) =>
      mergeShapes(left[index], right[index]),
    );
  }
  if (isRecord(left) && isRecord(right)) {
    return Object.fromEntries(
      Object.keys({ ...left, ...right }).map((key) => [key, mergeShapes(left[key], right[key])]),
    );
  }
  return left;
}

/** The texts of `content` in the given structure; a text it doesn't have is empty. */
function inShape(shape: unknown, content: unknown): unknown {
  if (Array.isArray(shape)) {
    const items: unknown[] = Array.isArray(content) ? content : [];
    return shape.map((item, index) => inShape(item, items[index]));
  }
  if (isRecord(shape)) {
    const record = isRecord(content) ? content : {};
    return Object.fromEntries(
      Object.entries(shape).map(([key, item]) => [key, inShape(item, record[key])]),
    );
  }
  return typeof content === "string" ? content : "";
}

/** Gives every language the same parts in the same order, without losing a text. */
export function alignStructure<Language extends string>(
  texts: LegalTexts<Language>,
): LegalTexts<Language> {
  const shape = documentPart(Object.values<Json>(texts).reduce(mergeShapes, {}) as Json);
  return mapTexts(texts, (document) => inShape(shape, document) as Json);
}

function mapTexts<Language extends string>(
  texts: LegalTexts<Language>,
  change: (document: Json, language: string) => Json,
): LegalTexts<Language> {
  return Object.fromEntries(
    Object.entries<Json>(texts).map(([language, document]) => [
      language,
      change(document, language),
    ]),
  ) as LegalTexts<Language>;
}

/** The parts that a part changes places with. */
function siblings(parent: unknown, key: string): string[] {
  if (Array.isArray(parent)) {
    return parent.map((_, index) => String(index));
  }
  if (!isRecord(parent)) {
    return [];
  }
  const group = [INTRO_PATTERN, SECTION_PATTERN].find((pattern) => pattern.test(key));
  return group ? keysLike(parent, group) : Object.keys(parent).filter((name) => name !== TITLE);
}

function kindOf(value: unknown, key: string): LegalNodeKind {
  if (Array.isArray(value)) {
    return "list";
  }
  if (isTable(value)) {
    return "table";
  }
  if (isRecord(value)) {
    return "group";
  }
  return key === TITLE ? "heading" : "paragraph";
}

function topKindOf(value: unknown, key: string): LegalNodeKind {
  if (key === TITLE || key === DIALOG) {
    return key;
  }
  return SECTION_PATTERN.test(key) ? "section" : kindOf(value, key);
}

/** What can be added after a part of this kind, and whether one of its kind must stay. */
const RULES: Record<
  LegalNodeKind,
  { add: readonly LegalAddableKind[]; arrange: boolean; keepOne: boolean }
> = {
  title: { add: ["paragraph", "section"], arrange: false, keepOne: true },
  heading: { add: ["paragraph", "list"], arrange: false, keepOne: true },
  paragraph: { add: ["paragraph", "list"], arrange: true, keepOne: false },
  section: { add: ["section"], arrange: true, keepOne: true },
  list: { add: ["paragraph", "list"], arrange: true, keepOne: false },
  item: { add: ["item"], arrange: true, keepOne: true },
  table: { add: ["paragraph", "list"], arrange: true, keepOne: false },
  row: { add: ["row"], arrange: true, keepOne: true },
  head: { add: [], arrange: false, keepOne: true },
  cell: { add: [], arrange: false, keepOne: true },
  dialog: { add: [], arrange: false, keepOne: true },
  dialogText: { add: [], arrange: false, keepOne: true },
  group: { add: ["paragraph", "list"], arrange: true, keepOne: false },
};
/** Paragraphs between the title and the first section stand alone, so no list fits there. */
const INTRO_ADD: readonly LegalAddableKind[] = ["paragraph", "section"];

function toNode(
  value: unknown,
  path: string[],
  peers: string[],
  kind: LegalNodeKind,
): LegalDraftNode {
  const rule = RULES[kind];
  const position = peers.indexOf(path[path.length - 1]);
  const intro = path.length === 1 && kind === "paragraph";
  return {
    path: path.join("."),
    kind,
    ...(typeof value === "string" ? { value } : { children: toChildren(value, path, kind) }),
    canAdd: [...(intro ? INTRO_ADD : rule.add)],
    canMoveUp: rule.arrange && position > 0,
    canMoveDown: rule.arrange && position >= 0 && position < peers.length - 1,
    canRemove: rule.arrange && !(rule.keepOne && peers.length === 1),
  };
}

function toChildren(value: unknown, path: string[], kind: LegalNodeKind): LegalDraftNode[] {
  if (kind === "table" && isTable(value)) {
    const rows = Object.keys(value.rows);
    return [
      toNode(value.headers, [...path, "headers"], [], "head"),
      ...rows.map((key) => toNode(value.rows[key], [...path, "rows", key], rows, "row")),
    ];
  }
  if (kind === "dialog") {
    return listPassages(value).map((passage) =>
      toNode(passage.value, [...path, ...passage.path.split(".")], [], "dialogText"),
    );
  }
  // The texts of a list item, a row and a head have a fixed place, like the item's title.
  const fixed = kind === "item" || kind === "row" || kind === "head";
  return Object.entries(isRecord(value) || Array.isArray(value) ? value : {}).map(([key, child]) =>
    toNode(
      child,
      [...path, key],
      siblings(value, key),
      kind === "list" ? "item" : fixed && typeof child === "string" ? "cell" : kindOf(child, key),
    ),
  );
}

/** The document as a tree, in the order in which readers see it. */
export function toDraftNodes(document: Json): LegalDraftNode[] {
  return Object.keys(document).map((key) => {
    const kind = topKindOf(document[key], key);
    return toNode(document[key], [key], siblings(document, key), kind);
  });
}

export function findNode(nodes: LegalDraftNode[], path: string): LegalDraftNode | undefined {
  for (const node of nodes) {
    const found = node.path === path ? node : findNode(node.children ?? [], path);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** The paths of the texts that are still empty. */
export function missingTexts(nodes: LegalDraftNode[]): string[] {
  return nodes.flatMap((node) =>
    node.value === undefined
      ? missingTexts(node.children ?? [])
      : node.value.trim()
        ? []
        : [node.path],
  );
}

const emptyLike = (value: unknown): unknown => inShape(value, undefined);

function unusedKey(parent: Json, prefix: string): string {
  let number = 1;
  while (`${prefix}${number}` in parent) {
    number += 1;
  }
  return `${prefix}${number}`;
}

function newPart(parent: Json, kind: LegalAddableKind, neighbour: unknown): [string, unknown] {
  switch (kind) {
    case "section":
      return [unusedKey(parent, "section"), { title: "", paragraph1: "" }];
    case "list":
      return [unusedKey(parent, "list"), [""]];
    case "row":
      return [unusedKey(parent, "row"), emptyLike(neighbour)];
    default:
      return [unusedKey(parent, "paragraph"), ""];
  }
}

function insertAfter(parent: Json, after: string, [key, value]: [string, unknown]): Json {
  const entries = Object.entries(parent);
  const index = entries.findIndex(([name]) => name === after);
  entries.splice(index + 1, 0, [key, value]);
  return Object.fromEntries(entries);
}

/** Sections and introductory paragraphs carry their position in their key: 1, 2, 3 … */
function numberKeys(document: Json): Json {
  const intros = keysLike(document, INTRO_PATTERN);
  const sections = keysLike(document, SECTION_PATTERN);
  return Object.fromEntries([
    ...keysLike(document, TITLE_PATTERN).map((key) => [key, document[key]]),
    ...intros.map((key, index) => [
      intros.length === 1 ? "intro" : `intro${index + 1}`,
      document[key],
    ]),
    ...sections.map((key, index) => [`section${index + 1}`, document[key]]),
    ...keysLike(document, DIALOG_PATTERN).map((key) => [key, document[key]]),
  ]) as Json;
}

const sectionTitles = (document: Json): string[] =>
  keysLike(document, SECTION_PATTERN)
    .map((key) => (document[key] as Json).title)
    .filter((title): title is string => typeof title === "string");

const hasNumberedHeadings = (document: Json) =>
  sectionTitles(document).some((title) => HEADING_NUMBER.test(title));

/** Numbers the headings of the sections again, if the document had numbered them. */
function numberHeadings(before: Json, after: Json): Json {
  if (!hasNumberedHeadings(before)) {
    return after;
  }
  const position = keysLike(after, SECTION_PATTERN);
  return Object.fromEntries(
    Object.entries(after).map(([key, section]) => {
      const title = isRecord(section) ? section.title : undefined;
      if (!position.includes(key) || typeof title !== "string" || !title.trim()) {
        return [key, section];
      }
      const text = title.replace(HEADING_NUMBER, "");
      return [key, { ...(section as Json), title: `${position.indexOf(key) + 1}. ${text}` }];
    }),
  );
}

/** Replaces the part at `path` with what `change` makes of it. */
function changeAt(value: unknown, path: string[], change: (part: unknown) => unknown): unknown {
  if (path.length === 0) {
    return change(value);
  }
  const [key, ...rest] = path;
  if (Array.isArray(value)) {
    return value.map((item, index): unknown =>
      String(index) === key ? changeAt(item, rest, change) : item,
    );
  }
  return Object.fromEntries(
    Object.entries(value as Json).map(([name, item]) => [
      name,
      name === key ? changeAt(item, rest, change) : item,
    ]),
  );
}

interface ChangedDocument {
  document: Json;
  /** Where the new or moved part is now; empty after a removal. */
  path: string;
}

function changeDocument(document: Json, change: LegalStructureChange): ChangedDocument {
  const path = change.path.split(".");
  const key = path[path.length - 1];
  let placed = "";

  const inParent = (parent: unknown): unknown => {
    if (Array.isArray(parent)) {
      const index = Number(key);
      const items = parent.slice() as unknown[];
      if (change.action === "add") {
        placed = String(index + 1);
        items.splice(index + 1, 0, emptyLike(parent[index]));
      } else {
        const [item] = items.splice(index, 1);
        if (change.action === "move") {
          const target = change.direction === "up" ? index - 1 : index + 1;
          placed = String(target);
          items.splice(target, 0, item);
        }
      }
      return items;
    }
    const record = parent as Json;
    if (change.action === "add") {
      let after = key;
      let part = newPart(record, change.kind, record[key]);
      if (path.length === 1 && change.kind === "paragraph") {
        part = [unusedKey(record, "intro"), ""];
      } else if (change.kind === "section" && !SECTION_PATTERN.test(key)) {
        // After the title or the introduction means before all other sections.
        after = [key, ...keysLike(record, INTRO_PATTERN)].slice(-1)[0];
      }
      [placed] = part;
      return insertAfter(record, after, part);
    }
    if (change.action === "remove") {
      return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
    }
    const peers = siblings(record, key);
    const other = peers[peers.indexOf(key) + (change.direction === "up" ? -1 : 1)];
    placed = key;
    const swapped = (name: string) => (name === key ? other : name === other ? key : name);
    return Object.fromEntries(
      Object.keys(record)
        .map(swapped)
        .map((name) => [name, record[name]]),
    );
  };

  const parentPath = path.slice(0, -1);
  const changed = changeAt(document, parentPath, inParent) as Json;
  const numbered = numberKeys(changed);
  // Numbering keeps the order, so the part has the same position among all keys.
  const place =
    parentPath.length > 0 ? placed : Object.keys(numbered)[Object.keys(changed).indexOf(placed)];
  return {
    document: numberHeadings(document, numbered),
    path: placed ? [...parentPath, place].join(".") : "",
  };
}

/** Whether the change is one that `toDraftNodes` offers for the part. */
export function allowsChange(node: LegalDraftNode, change: LegalStructureChange): boolean {
  switch (change.action) {
    case "add":
      return node.canAdd.includes(change.kind);
    case "remove":
      return node.canRemove;
    case "move":
      return change.direction === "up" ? node.canMoveUp : node.canMoveDown;
  }
}

/** Changes the structure in every language. The caller checks `allowsChange` first. */
export function changeStructure<Language extends string>(
  texts: LegalTexts<Language>,
  change: LegalStructureChange,
): { texts: LegalTexts<Language>; path: string } {
  let path = "";
  const changed = mapTexts(texts, (document) => {
    const result = changeDocument(document, change);
    path = result.path;
    return result.document;
  });
  return { texts: changed, path };
}

/** Puts a text in its place in one language. */
export function changeTextIn<Language extends string>(
  texts: LegalTexts<Language>,
  language: Language,
  path: string,
  text: string,
): LegalTexts<Language> {
  return mapTexts(texts, (document, code) =>
    code === language ? changeText(document, path, text) : document,
  );
}

/** Puts a text in its place. A section's heading keeps the number of the section. */
export function changeText(document: Json, path: string, text: string): Json {
  const changed = changeAt(document, path.split("."), () => text) as Json;
  return numberHeadings(document, changed);
}
