/**
 * Statuses of stories, criteria, epics and requirements.
 *
 * Each item's own file is authoritative. The index files repeat its status, and a
 * story may only be Done when every one of its criteria is.
 */

const ITEM_ID = /^(US-\d+\.\d+(?:-AC\d+)?|E\d+|N?FR-\d+)(?=[-.])/;
const STATUS_LINE = /^\*\*Status\*\*:[ \t]*(.*?)[ \t]*$/m;
/** Older criteria say Done where newer ones say Verified. */
const FINISHED_CRITERION = new Set(["Verified", "Done", "Superseded"]);

/** @param {string} fileName */
export function itemId(fileName) {
  return ITEM_ID.exec(fileName)?.[1] ?? null;
}

/** @param {string} content */
export function readStatus(content) {
  return STATUS_LINE.exec(content)?.[1] ?? null;
}

/**
 * The status an index shows. Older stories still say Proposed, which counts as
 * Open (see d.User_stories/INDEX.md). Criteria keep Proposed: there it means
 * that nobody has approved the criterion yet.
 *
 * @param {string} id
 * @param {string} status
 */
export function indexStatus(id, status) {
  return /^US-\d+\.\d+$/.test(id) && status === "Proposed" ? "Open" : status;
}

const cellsOf = (line) => line.split("|").map((cell) => cell.trim());

/** An index row's item, when its first cell holds an ID, linked or not. */
function rowId(cells) {
  return /^\[?(US-\d+\.\d+(?:-AC\d+)?|E\d+|N?FR-\d+)\]?(?:\(|$)/.exec(cells[1] ?? "")?.[1] ?? null;
}

/**
 * Compare one index with the items' own statuses.
 *
 * @param {string} content index file
 * @param {Map<string, string>} statuses item ID → status in its own file
 * @returns {{ problems: Array<{ id: string, listed: string, actual: string }>, fixed: string }}
 */
export function compareIndex(content, statuses) {
  const problems = [];
  let statusColumn = -1;
  const lines = content.split("\n").map((line) => {
    if (!line.startsWith("|")) {
      statusColumn = -1;
      return line;
    }
    const cells = cellsOf(line);
    if (cells.includes("Status")) {
      statusColumn = cells.indexOf("Status");
      return line;
    }
    const id = rowId(cells);
    const actual = id ? statuses.get(id) : undefined;
    if (!actual || statusColumn < 0 || cells[statusColumn] === actual) {
      return line;
    }
    problems.push({ id, listed: cells[statusColumn], actual });
    const parts = line.split("|");
    parts[statusColumn] = ` ${actual} `;
    return parts.join("|");
  });
  return { problems, fixed: lines.join("\n") };
}

/**
 * Stories that say Done although a criterion isn't.
 *
 * @param {Map<string, string>} statuses
 * @returns {Array<{ story: string, open: string[] }>}
 */
export function storiesDoneTooEarly(statuses) {
  const open = new Map();
  for (const [id, status] of statuses) {
    const story = /^(US-\d+\.\d+)-AC\d+$/.exec(id)?.[1];
    if (story && statuses.get(story) === "Done" && !FINISHED_CRITERION.has(status)) {
      open.set(story, [...(open.get(story) ?? []), id]);
    }
  }
  return [...open].map(([story, criteria]) => ({ story, open: criteria }));
}
