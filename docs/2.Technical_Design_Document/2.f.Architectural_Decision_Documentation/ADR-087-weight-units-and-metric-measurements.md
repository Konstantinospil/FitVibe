# ADR-087: Weight Units by Kind, and Metric Measurements

**Date:** 2026-12-30
**Status:** Accepted (2026-12-30, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-031, ADR-083, US-21.1-AC02, US-21.2-AC03, issue 89

---

## Context

One metric/imperial setting decided every weight. That does not fit an athlete in Britain, who weighs in stones, lifts kilogram plates and runs miles. Nobody could choose stones at all.

Body measurements broke the rule that everything is stored in metric units. An administrator could define a measurement in inches or pounds, and its values were stored that way. An imperial athlete saw every other measurement in centimetres and kilograms.

## Decision

1. **Storage is metric, without exception:** kilograms, metres and the metric unit that a measurement definition names. Only the app converts.
2. **Three preferences:**

   | Preference          | Values           | Applies to                                                      |
   | ------------------- | ---------------- | --------------------------------------------------------------- |
   | `measurementSystem` | metric, imperial | distances (with the exercise's profile, ADR-083) and lengths    |
   | `bodyWeightUnit`    | kg, lb, st       | the profile's weight and body measurements in kilograms         |
   | `loadUnit`          | kg, lb           | set loads, training volume and performance results in kilograms |

   The weight units follow the measurement system until the athlete chooses them. Choosing another system in Settings sets both again. The exercise plays no part in a weight's unit.

3. **Stones are for body weight only,** entered and shown with pounds (11 st 6 lb). Plates and dumbbells are not marked in stones.
4. **Measurement definitions are metric.** A length is in mm, cm, m or km, a weight in g or kg, a volume in ml or l. Each definition has one range. Kinds without an imperial counterpart keep a free unit.
5. **An imperial athlete sees lengths in inches, yards or miles, and height in feet and inches,** and types them so. Volumes stay in litres, because the US and the imperial gallon differ.
6. **Registration asks for the system first,** then for weight and an optional height in its units. With imperial, the athlete also picks pounds or stones; height is in feet and inches. Changing the units converts what was typed. The API receives kilograms and centimetres, plus the choices, which become the athlete's preferences. Height is optional because nothing at sign-up depends on it; it sharpens the VibeForm and the BMI.

## Consequences

- **Database:** `202612300003_store_measurements_in_metric` converts values and ranges by the unit a definition names, then drops `measurement_system` and the imperial ranges and renames the metric range to `min_value` and `max_value`. A definition whose unit it does not know keeps its values. Rolling back restores the columns, but the values stay metric. `202612300004_add_weight_unit_preferences` adds `users.body_weight_unit` and `users.load_unit`; empty means "follow the measurement system".
- **API:** measurement definitions return `minValue` and `maxValue` instead of `measurementSystem` and four range fields, and refuse imperial units with `MEASUREMENT_UNIT_INVALID`. Preferences return and accept both weight units.
- **Backoffice:** the measurement form offers metric units and no longer asks for a system.
- **Registration:** `profile` in the completion request accepts `measurement_system`, `body_weight_unit` and `height_cm`; the options return the height range.
- **Still in its own unit:** a weight file names its unit (kg or lb) and is stored in kilograms.

## Alternatives Considered

| Option                                    | Reason Rejected                                                    |
| ----------------------------------------- | ------------------------------------------------------------------ |
| A third system, "British"                 | Mixes differ by person; three choices cover them without new names |
| Stones for lifted weight too              | No equipment is marked in stones                                   |
| Keeping imperial definitions, labelled so | Two units for one kind of value, which every reader has to handle  |
