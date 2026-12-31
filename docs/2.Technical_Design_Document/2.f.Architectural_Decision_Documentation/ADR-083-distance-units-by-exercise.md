# ADR-083: The Exercise Decides the Distance Unit

**Date:** 2026-12-30
**Status:** Accepted (2026-12-30, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #820, ADR-042, US-5.1-AC03, US-1.4-AC02, issue 89

---

## Context

Every distance was entered and shown in metres, also with the setting "Imperial (lb, mi)". A 5 km run was `5000`, a 5-mile run `8047`. One unit per athlete does not solve this: people who run in miles swim in yards or in a 25 m pool, and rowing machines count metres everywhere.

## Decision

1. **Metres are the only stored unit.** The API takes and returns `distance_m`, on sets and on an exercise's own target; only the app converts. No unit is stored with a distance: the profile below says how to show it, never what the number means.
2. **The exercise names a profile, the preference picks the unit.** `exercises.distance_profile` is one of:

   | Profile | Metric | Imperial | Example             |
   | ------- | ------ | -------- | ------------------- |
   | `route` | km     | mi       | run, ride, hike     |
   | `pool`  | m      | yd       | swim                |
   | `short` | m      | yd       | sprint, sled, carry |
   | `erg`   | m      | m        | rowing machine      |

   Without a profile, an exercise is treated as `short`.

3. **The athlete can switch the unit beside the number.** The device remembers the choice per exercise.
4. **Switching never changes what is stored.** An untouched stored distance is converted; a typed number stays, because the unit is chosen to match it.
5. **Distances keep two decimals.** Whole metres lost yards: 29 yd came back as 30 yd.

## Consequences

- **Database:** migration `202612300001_add_exercise_distance_profile` adds the column, sets it once from an exercise's exact tags, and changes `distance_m` and `planned_distance_m` to `numeric(12,2)`. Rolling back rounds to whole metres. `202612300002_store_planned_exercise_distance_in_metres` converts the exercise-level target, which was in kilometres, and renames it from `distance` to `distance_m`.
- **API:** sessions and Library workouts return the exercise's profile. It is read from the exercise, not kept as a snapshot, so correcting a profile also changes how past workouts are shown.
- **Exercise forms:** athletes and administrators can choose the profile.
- **The remembered unit stays on the device.** It is not in the account, so another device starts from the default.

## Alternatives Considered

| Option                              | Reason Rejected                                                      |
| ----------------------------------- | -------------------------------------------------------------------- |
| One distance unit per athlete       | Wrong for swimming, rowing and sprints                               |
| Deriving the unit from tags         | Tags are free text; matching parts of them takes "throw" for a "row" |
| Storing the entered unit with a set | Every calculation on distances would have to convert                 |
