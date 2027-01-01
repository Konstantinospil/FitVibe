import {
  alignStructure,
  allowsChange,
  changeStructure,
  changeText,
  documentPart,
  findNode,
  missingTexts,
  toDraftNodes,
  type LegalStructureChange,
  type LegalTexts,
} from "../../../../apps/backend/src/modules/legal/legal.structure.js";
import { startingLegalTexts } from "../../test-helpers/legal-texts.js";
import {
  LEGAL_DOCUMENT_TYPES,
  SUPPORTED_LEGAL_LANGUAGES,
} from "../../../../apps/backend/src/modules/legal/legal.registry.js";

const texts = (): LegalTexts => ({
  en: {
    title: "Terms",
    intro: "Welcome",
    section1: { title: "1. Age", items: ["Old enough", "Not a robot"] },
    section2: { title: "2. Data", subtitle: "We store:", note: "Ask us." },
  },
  de: {
    title: "Bedingungen",
    intro: "Willkommen",
    section1: { title: "1. Alter", items: ["Alt genug", "Kein Roboter"] },
    section2: { title: "2. Daten", subtitle: "Wir speichern:", note: "Frag uns." },
  },
});

const withoutNumber = (text?: string) => text?.replace(/^\d+\. /, "");

/** Makes a change that is offered, and checks that the answer names the right part. */
const change = (before: LegalTexts, step: LegalStructureChange) => {
  const node = findNode(toDraftNodes(before.en), step.path);
  expect(node && allowsChange(node, step)).toBe(true);
  const after = changeStructure(before, step);
  const placed = findNode(toDraftNodes(after.texts.en), after.path);
  if (step.action === "move") {
    expect(withoutNumber(placed?.children?.[0].value ?? placed?.value)).toBe(
      withoutNumber(node?.children?.[0].value ?? node?.value),
    );
  } else if (step.action === "add") {
    expect(placed?.kind).toBe(step.kind);
    expect(missingTexts(placed ? [placed] : [])).not.toEqual([]);
  } else {
    expect(after.path).toBe("");
  }
  return after.texts;
};
const offers = (path: string, step: LegalStructureChange, document = texts().en) => {
  const node = findNode(toDraftNodes(document), path);
  return node ? allowsChange(node, step) : undefined;
};

describe("structure of legal documents", () => {
  it("adds an empty section in every language and numbers the headings again", () => {
    const changed = change(texts(), { action: "add", path: "section1", kind: "section" });
    expect(Object.keys(changed.de)).toEqual(["title", "intro", "section1", "section2", "section3"]);
    expect(changed.de.section2).toEqual({ title: "", paragraph1: "" });
    expect(changed.de.section3).toMatchObject({ title: "3. Daten" });
    expect(changed.en.section3).toMatchObject({ title: "3. Data", note: "Ask us." });
    expect(missingTexts(toDraftNodes(changed.en))).toEqual([
      "section2.title",
      "section2.paragraph1",
    ]);
  });

  it("adds a section after the introduction as the first one", () => {
    for (const path of ["title", "intro"]) {
      const changed = change(texts(), { action: "add", path, kind: "section" });
      expect(changed.en.section1).toEqual({ title: "", paragraph1: "" });
      expect(changed.en.section2).toMatchObject({ title: "2. Age" });
    }
  });

  it("numbers the paragraphs of the introduction", () => {
    const added = change(texts(), { action: "add", path: "title", kind: "paragraph" });
    expect(Object.keys(added.en).slice(0, 3)).toEqual(["title", "intro1", "intro2"]);
    expect(added.en).toMatchObject({ intro1: "", intro2: "Welcome" });
    expect(change(added, { action: "remove", path: "intro1" })).toEqual(texts());
  });

  it("moves and removes sections with their texts", () => {
    const moved = change(texts(), { action: "move", path: "section2", direction: "up" });
    expect(moved.de.section1).toMatchObject({ title: "1. Daten", note: "Frag uns." });
    expect(moved.de.section2).toMatchObject({ title: "2. Alter" });
    expect(change(moved, { action: "move", path: "section1", direction: "down" })).toEqual(texts());
    const removed = change(texts(), { action: "remove", path: "section1" });
    expect(Object.keys(removed.en)).toEqual(["title", "intro", "section1"]);
    expect(removed.en.section1).toMatchObject({ title: "1. Data" });
  });

  it("adds, moves and removes paragraphs and lists inside a section", () => {
    const added = change(texts(), { action: "add", path: "section2.subtitle", kind: "list" });
    expect(added.en.section2).toEqual({
      title: "2. Data",
      subtitle: "We store:",
      list1: [""],
      note: "Ask us.",
    });
    expect(Object.keys(added.en.section2 as object)).toEqual([
      "title",
      "subtitle",
      "list1",
      "note",
    ]);
    const first = change(added, { action: "add", path: "section2.title", kind: "paragraph" });
    expect(Object.keys(first.de.section2 as object)[1]).toBe("paragraph1");
    const moved = change(added, { action: "move", path: "section2.note", direction: "up" });
    expect(Object.keys(moved.de.section2 as object)).toEqual([
      "title",
      "subtitle",
      "note",
      "list1",
    ]);
    expect(change(added, { action: "remove", path: "section2.list1" })).toEqual(texts());
  });

  it("adds, moves and removes list items", () => {
    const path = "section1.items.0";
    const added = change(texts(), { action: "add", path, kind: "item" });
    expect(added.de.section1).toMatchObject({ items: ["Alt genug", "", "Kein Roboter"] });
    const down = change(texts(), { action: "move", path, direction: "down" });
    expect(down.de.section1).toMatchObject({ items: ["Kein Roboter", "Alt genug"] });
    const up = change(down, { action: "move", path: "section1.items.1", direction: "up" });
    expect(up).toEqual(texts());
    const removed = change(texts(), { action: "remove", path });
    expect(removed.en.section1).toMatchObject({ items: ["Not a robot"] });
  });

  it("gives a new item and a new row the fields of their neighbours", () => {
    const start = {
      en: {
        section1: {
          title: "Rights",
          items: [{ title: "Access", content: "Ask" }],
          table: { headers: { a: "What", b: "Why" }, rows: { mail: { a: "Mail", b: "Contact" } } },
        },
      },
    };
    const withItem = change(start, { action: "add", path: "section1.items.0", kind: "item" });
    expect(withItem.en.section1).toMatchObject({
      items: [
        { title: "Access", content: "Ask" },
        { title: "", content: "" },
      ],
    });
    const rowPath = "section1.table.rows.mail";
    const withRow = change(start, { action: "add", path: rowPath, kind: "row" });
    expect(withRow.en.section1).toMatchObject({
      table: { rows: { mail: { a: "Mail" }, row1: { a: "", b: "" } } },
    });
    expect(offers(rowPath, { action: "remove", path: rowPath }, start.en)).toBe(false);
    expect(offers(rowPath, { action: "remove", path: rowPath }, withRow.en)).toBe(true);
    const cells = findNode(toDraftNodes(start.en), "section1.items.0")?.children;
    expect(cells?.map(({ kind, canRemove }) => [kind, canRemove])).toEqual([
      ["cell", false],
      ["cell", false],
    ]);
  });

  it("offers only what keeps the document whole", () => {
    expect(offers("title", { action: "remove", path: "title" })).toBe(false);
    expect(offers("section1", { action: "move", path: "section1", direction: "up" })).toBe(false);
    expect(offers("section2", { action: "move", path: "section2", direction: "down" })).toBe(false);
    expect(offers("intro", { action: "add", path: "intro", kind: "list" })).toBe(false);
    expect(offers("section1.title", { action: "remove", path: "section1.title" })).toBe(false);
    const last = change(texts(), { action: "remove", path: "section1" });
    expect(offers("section1", { action: "remove", path: "section1" }, last.en)).toBe(false);
  });

  it("keeps the number of a heading that is changed, and adds none to other documents", () => {
    const heading = (document: Record<string, unknown>) =>
      findNode(toDraftNodes(document), "section2.title")?.value;
    expect(heading(changeText(texts().en, "section2.title", "Your data"))).toBe("2. Your data");
    expect(heading(changeText(texts().en, "section2.title", "7. Your data"))).toBe("2. Your data");
    const plain = { section1: { title: "Age" }, section2: { title: "Data" } };
    expect(heading(changeText(plain, "section2.title", "Your data"))).toBe("Your data");
  });

  it("aligns the languages without losing a text", () => {
    const uneven = texts();
    uneven.de.section2 = { note: "Frag uns.", title: "2. Daten", extra: "Nur hier" };
    const { en, de } = alignStructure(uneven);
    expect(Object.keys(de.section2 as object)).toEqual(["title", "subtitle", "note", "extra"]);
    expect(de.section2).toMatchObject({ subtitle: "", extra: "Nur hier" });
    expect(missingTexts(toDraftNodes(en))).toEqual(["section2.extra"]);
    expect(missingTexts(toDraftNodes(de))).toEqual(["section2.subtitle"]);
  });

  it("leaves out what is not part of the document", () => {
    const content = { section2: { title: "B" }, required: "Required", section10: {}, section1: {} };
    expect(Object.keys(documentPart(content))).toEqual(["section1", "section2", "section10"]);
  });

  it.each(LEGAL_DOCUMENT_TYPES)(
    "finds nothing to align or fill in the %s that the database starts with",
    (type) => {
      const authored = Object.fromEntries(
        SUPPORTED_LEGAL_LANGUAGES.map((language) => [
          language,
          documentPart(startingLegalTexts(type)[language]),
        ]),
      );
      expect(JSON.stringify(alignStructure(authored))).toBe(JSON.stringify(authored));
      expect(toDraftNodes(authored.en).length).toBeGreaterThan(1);
      expect(missingTexts(toDraftNodes(authored.en))).toEqual([]);
    },
  );

  it("keeps the cookie dialog apart, with a fixed place for each text", () => {
    const dialog = { title: "Cookies", actions: { acceptAll: "Accept" } };
    const start = { en: { dialog, ...texts().en }, de: { ...texts().de, dialog } };
    const aligned = alignStructure(start);
    const node = toDraftNodes(aligned.en).at(-1);
    expect(node).toMatchObject({ path: "dialog", kind: "dialog", canAdd: [], canRemove: false });
    expect(node?.children).toEqual([
      expect.objectContaining({ path: "dialog.title", kind: "dialogText", canRemove: false }),
      expect.objectContaining({ path: "dialog.actions.acceptAll", value: "Accept", canAdd: [] }),
    ]);
    const removed = change(aligned, { action: "remove", path: "section1" });
    expect(removed.de.dialog).toEqual(dialog);
    expect(changeText(removed.de, "dialog.actions.acceptAll", "Ja").dialog).toEqual({
      title: "Cookies",
      actions: { acceptAll: "Ja" },
    });
  });
});
