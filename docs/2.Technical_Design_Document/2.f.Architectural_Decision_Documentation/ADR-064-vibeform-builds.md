# ADR-064: Vibeform Builds Are Reshaped Outlines

**Date:** 2026-12-23
**Status:** Accepted (2026-12-25)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-041 (capability model), ADR-055 (shared building blocks), FR-015, Issues #271 and #348, product decisions of 2026-11-26

---

## Context

Athletes choose a base form in Settings. The decisions of 2026-11-26 name four builds from the Figma component "Vibeforms" (node `91:5616`) and say that each Vibe changes the whole figure, never one body part. The designs are filled outlines, so the line widths that shape `flow` do not apply to them.

Reading the component showed that **Standard and Variante3 are the same drawing**. It holds three distinct builds.

## Decision

1. The builds are `standard` (Standard and Variante3), `broad` (Variante2) and `slender` (Variante4), next to `flow`. `flow` stays the default. The stored codes describe the shape and make no statement about sex, health or fitness.
2. The outlines are stored as data (`buildOutlines.json`), rounded to whole drawing units, and bent point by point by one function. An athlete at the middle of every scale sees the designed outline, leaning as `flow` does.
3. The Vibes act on the whole figure:

   | Input                                            | Effect                                             |
   | ------------------------------------------------ | -------------------------------------------------- |
   | Strength (upper and lower load) and body profile | Width of the upper and lower regions               |
   | Agility                                          | Sway and tilt                                      |
   | Endurance                                        | Lean, and a contour that draws the shapes together |
   | Explosivity                                      | Flare towards both ends                            |
   | Intelligence                                     | Light of the head                                  |
   | Regeneration                                     | Colour saturation and pulse                        |

4. Each shape keeps its Figma colour, which is the matching `--vibe-label-*` token. The colour identifies; it is not a score for that body part.

## Consequences

- No migration: `template_code` is validated by the API, and unknown stored codes are refused as before.
- A new build needs an outline, a code in `VIBEFORM_TEMPLATE_VERSIONS` and a name in five languages.
- The product owner settled on these three builds for Milestone 2 on 2026-12-23. Further forms are separate work (#783).
