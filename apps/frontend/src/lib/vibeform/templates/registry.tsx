import { lazy, type ComponentType } from "react";
import type { VibeformTemplateCode } from "@fitvibe/types";
import { FlowVibeform } from "./FlowVibeform";
import type { VibeformTemplateProps } from "./VibeformTemplate";

// The outlines are downloaded only for athletes who chose a build.
const BuildVibeform = lazy(async () => ({
  default: (await import("./BuildVibeform")).BuildVibeform,
}));

/** The drawing behind each base form in VIBEFORM_TEMPLATE_CODES. */
export const VIBEFORM_TEMPLATES: Record<
  VibeformTemplateCode,
  ComponentType<VibeformTemplateProps>
> = {
  flow: FlowVibeform,
  standard: (props) => <BuildVibeform build="standard" {...props} />,
  broad: (props) => <BuildVibeform build="broad" {...props} />,
  slender: (props) => <BuildVibeform build="slender" {...props} />,
};

export function isVibeformTemplate(code: string): code is VibeformTemplateCode {
  return Object.hasOwn(VIBEFORM_TEMPLATES, code);
}
