import type { VibeformTemplateCode } from "@fitvibe/types";

/** Every base form an athlete can choose, in the order Settings offers them. */
export const VIBEFORM_TEMPLATE_CODES = [
  "flow",
  "standard",
  "broad",
  "slender",
] as const satisfies readonly VibeformTemplateCode[];

export const DEFAULT_VIBEFORM_TEMPLATE: VibeformTemplateCode = "flow";
