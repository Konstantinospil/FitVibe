import {
  PARAMETER_REGISTRY,
  PARAMETER_KEYS,
  type ParameterDefinition,
  type ParameterValues,
} from "../parameters/parameters.registry.js";
import type { SupportedLegalLanguage } from "./legal.registry.js";

/**
 * Legal texts quote values by name, for example `{{minAgeYears}}`, so a text can't say
 * something else than the software does. Publishing puts the values in (ADR-080).
 */
const TOKEN_PATTERN = /\{\{([^{}]*)\}\}/g;
const DAY_MINUTES = 1440;
const HOUR_MINUTES = 60;

const inUnit = (language: string, value: number, unit: "minute" | "hour" | "day") =>
  new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: "long" }).format(value);

function quote(
  definition: ParameterDefinition,
  value: string | number,
  language: SupportedLegalLanguage,
): string {
  if (typeof value === "string" || definition.kind === "years") {
    return String(value);
  }
  if (definition.kind === "days") {
    return inUnit(language, value, "day");
  }
  if (value > 0 && value % DAY_MINUTES === 0) {
    return inUnit(language, value / DAY_MINUTES, "day");
  }
  return value > 0 && value % HOUR_MINUTES === 0
    ? inUnit(language, value / HOUR_MINUTES, "hour")
    : inUnit(language, value, "minute");
}

const TOKENS: ReadonlySet<string> = new Set(
  PARAMETER_KEYS.map((key) => PARAMETER_REGISTRY[key].token),
);

/** Names between double braces that no parameter has. */
export function unknownTokens(text: string): string[] {
  return [...text.matchAll(TOKEN_PATTERN)]
    .map(([, name]) => name.trim())
    .filter((name) => !TOKENS.has(name));
}

function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") {
    return change(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => mapStrings(item, change));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]),
    );
  }
  return value;
}

/** The document with every quoted value put in, as readers of this language see it. */
export function putInValues(
  content: Record<string, unknown>,
  values: ParameterValues,
  language: SupportedLegalLanguage,
): Record<string, unknown> {
  const quoted = new Map<string, string>(
    PARAMETER_KEYS.map((key) => {
      const definition: ParameterDefinition = PARAMETER_REGISTRY[key];
      return [definition.token, quote(definition, values[key], language)];
    }),
  );
  return mapStrings(content, (text) =>
    text.replace(TOKEN_PATTERN, (found, name: string) => quoted.get(name.trim()) ?? found),
  ) as Record<string, unknown>;
}

export interface LegalTextPassage {
  /** Where the passage is, for example `section1.items.0`. */
  path: string;
  value: string;
}

/** Every passage of a document in its order, lists included. */
export function listPassages(value: unknown, path = ""): LegalTextPassage[] {
  if (typeof value === "string") {
    return [{ path, value }];
  }
  if (!value || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, item]) =>
    listPassages(item, path ? `${path}.${key}` : key),
  );
}
