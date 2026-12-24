import { isoDaySchema } from "../../utils/days.js";
import { lbToKg } from "../../utils/units.js";

/** Room for the longest IANA time zone name. */
export const TIME_ZONE_MAX_LENGTH = 64;

/** Bounds of one weight file. The upload stays under the API's JSON body limit. */
export const WEIGHT_IMPORT_LIMITS = { maxCharacters: 500_000, maxRows: 2000 } as const;

export type WeightRowProblem =
  | "missing_value"
  | "invalid_date"
  | "future_date"
  | "duplicate_date"
  | "not_a_number"
  | "out_of_range";

export interface WeightRow {
  day: string;
  kg: number;
}

export interface ParsedWeightFile {
  rows: WeightRow[];
  errors: Array<{ line: number; reason: WeightRowProblem }>;
}

export class WeightFileError extends Error {
  constructor(
    readonly code: "WEIGHT_IMPORT_COLUMNS" | "WEIGHT_IMPORT_EMPTY" | "WEIGHT_IMPORT_TOO_LONG",
  ) {
    super(code);
  }
}

const BYTE_ORDER_MARK = /^\uFEFF/;
const DECIMALS_STORED = 4;
const NUMBER = /^\d+(\.\d+)?$/;

/** Cells of one line; a quoted cell may contain the separator and doubled quotes. */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += char;
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === separator && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  return [...cells, cell.trim()];
}

function readWeight(
  text: string,
  file: { separator: string; unit: "kg" | "lb"; minKg: number; maxKg: number },
): number | "not_a_number" | "out_of_range" {
  // Spreadsheets that separate with semicolons write decimals with a comma.
  const normalized = file.separator === ";" ? text.replace(",", ".") : text;
  if (!NUMBER.test(normalized)) {
    return "not_a_number";
  }
  const value = Number(normalized);
  const kg = Number((file.unit === "lb" ? lbToKg(value) : value).toFixed(DECIMALS_STORED));
  return kg >= file.minKg && kg <= file.maxKg ? kg : "out_of_range";
}

/**
 * Reads a CSV file with the columns `date` and `weight`, in any order and next
 * to others (US-25.2-AC01). Line numbers are those a spreadsheet shows. The
 * first of two lines with the same date counts, the later one is an error.
 */
export function parseWeightFile(
  content: string,
  options: { unit: "kg" | "lb"; today: string; minKg: number; maxKg: number },
): ParsedWeightFile {
  const lines = content.replace(BYTE_ORDER_MARK, "").split(/\r\n|\n|\r/);
  const separator = lines[0].includes(";") ? ";" : ",";
  const header = splitLine(lines[0], separator).map((name) => name.toLowerCase());
  const dateColumn = header.indexOf("date");
  const weightColumn = header.indexOf("weight");
  if (dateColumn < 0 || weightColumn < 0) {
    throw new WeightFileError("WEIGHT_IMPORT_COLUMNS");
  }
  const filled = lines
    .map((text, index) => ({ text, line: index + 1 }))
    .slice(1)
    .filter(({ text }) => text.trim() !== "");
  if (filled.length === 0) {
    throw new WeightFileError("WEIGHT_IMPORT_EMPTY");
  }
  if (filled.length > WEIGHT_IMPORT_LIMITS.maxRows) {
    throw new WeightFileError("WEIGHT_IMPORT_TOO_LONG");
  }

  const result: ParsedWeightFile = { rows: [], errors: [] };
  const seen = new Set<string>();
  for (const { text, line } of filled) {
    const cells = splitLine(text, separator);
    const day = cells[dateColumn] ?? "";
    const weight = cells[weightColumn] ?? "";
    const reject = (reason: WeightRowProblem) => result.errors.push({ line, reason });
    if (day === "" || weight === "") {
      reject("missing_value");
    } else if (!isoDaySchema.safeParse(day).success) {
      reject("invalid_date");
    } else if (day > options.today) {
      reject("future_date");
    } else if (seen.has(day)) {
      reject("duplicate_date");
    } else {
      const kg = readWeight(weight, { separator, ...options });
      if (typeof kg === "string") {
        reject(kg);
      } else {
        seen.add(day);
        result.rows.push({ day, kg });
      }
    }
  }
  return result;
}
