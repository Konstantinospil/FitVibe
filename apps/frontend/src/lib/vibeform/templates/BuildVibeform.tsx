import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { VibeKey } from "../../../constants/vibes";
import { toVibeformCssVariables } from "../css-variables";
import outlines from "./buildOutlines.json";
import { BUILD_VIEW } from "./buildSize";
import { BUILD_CENTRE, reshapeOutline } from "./reshapeOutline";
import type { VibeformTemplateProps } from "./VibeformTemplate";
import "./FlowVibeform.css";

export type VibeformBuild = keyof typeof outlines;

/** The label colour each shape has in the Figma component; colours identify, they don't score. */
const SHAPE_VIBES = {
  head: "intelligence",
  leftArm: "agility",
  rightArm: "explosivity",
  hip: "strength",
  rightLeg: "endurance",
  leftLeg: "regeneration",
} as const satisfies Record<keyof (typeof outlines)[VibeformBuild], VibeKey>;

const SHAPES = Object.keys(SHAPE_VIBES) as Array<keyof typeof SHAPE_VIBES>;

const VIEW_BOX = [BUILD_VIEW.x, BUILD_VIEW.y, BUILD_VIEW.width, BUILD_VIEW.height].join(" ");

/** Outline width at full continuity: it draws the shapes closer together. */
const CONTOUR_WIDTH = 14;

export interface BuildVibeformProps extends VibeformTemplateProps {
  build: VibeformBuild;
}

/** One of the designed builds, reshaped as a whole by the athlete's values (ADR-064). */
export function BuildVibeform({
  build,
  parameters,
  motionEnabled,
  style,
  ...svgProps
}: BuildVibeformProps) {
  const { t } = useTranslation();
  const { geometry, colors } = parameters;
  const paths = useMemo(
    () => SHAPES.map((shape) => ({ shape, d: reshapeOutline(outlines[build][shape], geometry) })),
    [build, geometry],
  );

  return (
    <svg
      viewBox={VIEW_BOX}
      role="img"
      aria-label={t("dashboard.vibeformAccessibleLabel")}
      data-vibeform-template={build}
      data-motion-enabled={motionEnabled}
      style={{
        ...toVibeformCssVariables(parameters),
        filter: `saturate(${colors.saturation})`,
        ...style,
      }}
      {...svgProps}
    >
      <g
        className={motionEnabled ? "vibeform-pulse" : undefined}
        transform={`translate(${BUILD_CENTRE.x} ${BUILD_CENTRE.y}) rotate(${geometry.forwardLeanDeg}) scale(1 ${geometry.heightScale}) translate(${-BUILD_CENTRE.x} ${-BUILD_CENTRE.y})`}
      >
        {paths.map(({ shape, d }) => {
          const color = `var(--vibe-label-${SHAPE_VIBES[shape]})`;
          return (
            <path
              key={shape}
              d={d}
              data-shape={shape}
              style={{
                fill: color,
                stroke: color,
                filter: shape === "head" ? `brightness(${colors.headLight})` : undefined,
              }}
              strokeWidth={CONTOUR_WIDTH * geometry.continuity}
              strokeLinejoin="round"
            />
          );
        })}
      </g>
    </svg>
  );
}
