/**
 * The global exercises whose distance counts for the run, ride and row badges.
 * An exercise has no other mark for this since tags are gone (ADR-085); the test
 * checks the ids against global-exercises.json.
 */
export const DISTANCE_FAMILIES = {
  run: [
    "e0300000-0000-4000-8000-000000000001", // Run
    "e0700000-0000-4000-8000-000000000001", // Treadmill Run
    "e0300000-0000-4000-8000-000000000008", // Trail Run
    "e0700000-0000-4000-8000-000000000027", // Track Run
    "e0700000-0000-4000-8000-000000000028", // Uphill Run
    "e0700000-0000-4000-8000-000000000029", // Obstacle Run
    "e0700000-0000-4000-8000-000000000030", // Canicross
    "e0700000-0000-4000-8000-000000000032", // Backward Run
    "e0400000-0000-4000-8000-000000000040", // Sprint
    "e0400000-0000-4000-8000-000000000043", // Hill Sprint
    "e0400000-0000-4000-8000-000000000045", // Band-Resisted Sprint
    "e0700000-0000-4000-8000-000000000158", // Hurdle Run
    "e0300000-0000-4000-8000-000000000037", // Aqua Jog
  ],
  ride: [
    "77777777-7777-4777-8777-777777777781", // Cycle
    "e0300000-0000-4000-8000-000000000015", // Indoor Cycle
    "e0700000-0000-4000-8000-000000000037", // Gravel Ride
    "e0700000-0000-4000-8000-000000000038", // Mountain Bike Ride
    "e0700000-0000-4000-8000-000000000039", // Downhill Mountain Bike
    "e0700000-0000-4000-8000-000000000040", // Cyclocross Ride
    "e0700000-0000-4000-8000-000000000041", // E-Bike Ride
    "e0700000-0000-4000-8000-000000000042", // BMX Ride
    "e0700000-0000-4000-8000-000000000043", // Hand Cycle
    "e0700000-0000-4000-8000-000000000044", // Unicycle Ride
    "e0700000-0000-4000-8000-000000000021", // Recumbent Bike
    "e0700000-0000-4000-8000-000000000022", // Hand Bike Machine
    "e0300000-0000-4000-8000-000000000033", // Air Bike
  ],
  row: [
    "e0300000-0000-4000-8000-000000000025", // Indoor Row
    "e0700000-0000-4000-8000-000000000015", // Sculling
    "e0700000-0000-4000-8000-000000000016", // Sweep Rowing
  ],
} as const;

export type DistanceFamily = keyof typeof DISTANCE_FAMILIES;

const FAMILY_BY_EXERCISE = new Map<string, DistanceFamily>(
  (Object.keys(DISTANCE_FAMILIES) as DistanceFamily[]).flatMap((family) =>
    DISTANCE_FAMILIES[family].map((id) => [id, family] as const),
  ),
);

export const distanceFamilyOf = (exerciseId: string | null | undefined) =>
  exerciseId ? FAMILY_BY_EXERCISE.get(exerciseId) : undefined;
