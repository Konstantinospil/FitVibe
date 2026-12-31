import { useTranslation } from "react-i18next";
import { BODY_AREAS, type BodyArea } from "../../constants/bodyAreas";
import {
  BODY_MAP_HEIGHT,
  BODY_MAP_SHAPES,
  BODY_MAP_SIDES,
  BODY_MAP_WIDTH,
  BODY_OUTLINE,
} from "./bodyMapShapes";
import "./BodyMap.css";

export interface BodyMapProps {
  /** The chosen area; `full_body` marks every part. */
  value: BodyArea | null;
  onChange: (area: BodyArea) => void;
}

const MIRROR = `matrix(-1 0 0 1 ${BODY_MAP_WIDTH} 0)`;

/** The same shapes on both halves of the body. */
const BothHalves = ({ paths }: { paths: readonly string[] }) => (
  <>
    {[undefined, MIRROR].map((transform) => (
      <g key={transform ?? "drawn"} transform={transform}>
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    ))}
  </>
);

/**
 * A front and a back view of the body to tap or click (US-2.11-AC03). It is
 * hidden from screen readers and not in the tab order: always show the same
 * areas as buttons next to it.
 */
export function BodyMap({ value, onChange }: BodyMapProps) {
  const { t } = useTranslation();

  return (
    <div className="body-map">
      {BODY_MAP_SIDES.map((side) => (
        <figure key={side} className="body-map__side">
          <svg
            viewBox={`0 0 ${BODY_MAP_WIDTH} ${BODY_MAP_HEIGHT}`}
            aria-hidden="true"
            data-side={side}
          >
            <g className="body-map__outline">
              <BothHalves paths={[BODY_OUTLINE]} />
            </g>
            {BODY_AREAS.map((area) => {
              const paths = BODY_MAP_SHAPES[side][area];
              return paths ? (
                <g
                  key={area}
                  className="body-map__area"
                  data-area={area}
                  data-selected={value === area || value === "full_body"}
                  onClick={() => onChange(area)}
                >
                  <BothHalves paths={paths} />
                </g>
              ) : null;
            })}
          </svg>
          <figcaption className="typography-supporting" aria-hidden="true">
            {t(`bodyMap.${side}`)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
