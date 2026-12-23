import type { ComponentType } from "react";
import type { VibeformTemplateCode } from "@fitvibe/types";
import { BuildVibeform } from "./BuildVibeform";
import { FlowVibeform } from "./FlowVibeform";
import type { VibeformTemplateProps } from "./VibeformTemplate";

export const DEFAULT_VIBEFORM_TEMPLATE: VibeformTemplateCode = "flow";

/** Every base form an athlete can choose, in the order Settings offers them. */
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
