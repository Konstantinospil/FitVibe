export const TRAINING_DATA_CONFIG = {
  // Longest custom Insights range; the server enforces the same (PROGRESS_MAX_RANGE_DAYS).
  progressMaxRangeDays: 366,
  // A new custom range starts as the last 30 days, today included.
  progressCustomRangeDefaultDays: 30,
  homeRecentFeedLimit: 12,
  // Comments loaded for one shared workout; the server accepts at most
  // FEED_COMMENT_PAGE_MAX_LIMIT per request.
  feedCommentPageLimit: 50,
  // Longest comment and report reason; the server enforces the same limits
  // (FEED_COMMENT_MAX_LENGTH, FEED_REPORT_REASON_MAX_LENGTH).
  feedCommentMaxLength: 500,
  feedReportReasonMaxLength: 200,
  // Performances on Home's monthly Billboard; the server returns at most 50
  // (FEED_BILLBOARD_MAX_LIMIT) and defaults to the same 10.
  homeBillboardLimit: 10,
  // Earlier values shown when recording a measurement; the server returns at most
  // 100 (MEASUREMENT_HISTORY_LIMITS).
  measurementHistoryLimit: 10,
  // Places on the Dashboard leaderboard; the server returns at most 100
  // (FEED_LEADERBOARD_MAX_LIMIT).
  leaderboardLimit: 10,
  // Followers or followed athletes per page; the server returns at most 100
  // (FEED_FOLLOW_PAGE_MAX_LIMIT).
  followPageSize: 10,
  // Bookmarked workouts per page; the server returns at most 100
  // (FEED_BOOKMARK_PAGE_MAX_LIMIT).
  libraryBookmarkPageSize: 20,
  // Share links or blocked athletes per page; the server returns at most 100
  // (SHARE_LINK_PAGE_MAX_LIMIT, FEED_BLOCK_PAGE_MAX_LIMIT).
  socialPageSize: 10,
  // Points entries loaded at a time; the server returns at most 100.
  pointsHistoryPageSize: 25,
  // Past fasts per page; the server returns at most 50 (FAST_LIST_LIMITS).
  fastPageSize: 10,
  // Progress photos per page; the server returns at most 100 (PROGRESS_PHOTO_PAGE_LIMITS).
  progressPhotoPageSize: 6,
  // Consent to daily tracking (ADR-068): the version of the text `trackingConsent`. The
  // server keeps the same; a contract test compares them.
  trackingConsentVersion: "2026-12-27",
  // Largest weight file, in bytes; the server counts characters and enforces the
  // same number (WEIGHT_IMPORT_LIMITS).
  weightImportMaxBytes: 500_000,
  // Body areas a calendar day names before it counts the rest (US-25.4-AC01).
  calendarBodyAreasShown: 3,
  homePreviousActivitiesLimit: 6,
  // Reusable workouts (ADR-052): name bounds and Library page size. The server
  // enforces the same (WORKOUT_NAME_LIMITS, WORKOUT_LIST_MAX_LIMIT is 50).
  workoutNameMinLength: 2,
  workoutNameMaxLength: 100,
  libraryWorkoutPageSize: 20,
  calendarSessionLimit: 200,
  // GET /sessions accepts at most 100 records per request.
  calendarApiPageLimit: 100,
  calendarGridDayCount: 42,
  // Week and day views show at least these hours; earlier or later sessions extend the range.
  calendarDayStartHour: 6,
  calendarDayEndHour: 22,
  // Planned session length, in minutes. The server enforces the same bounds and
  // defaults new sessions to 60 minutes; resizing moves in steps of 15 minutes.
  sessionDurationMinMinutes: 5,
  sessionDurationMaxMinutes: 720,
  sessionDurationDefaultMinutes: 60,
  sessionDurationStepMinutes: 15,
  // Set results the server accepts: effort (RPE) 1–10 and an optional heart rate of
  // 20–250 bpm. The server enforces the same bounds.
  setRpeMin: 1,
  setRpeMax: 10,
  setHeartRateMinBpm: 20,
  setHeartRateMaxBpm: 250,
  // Largest single intake entry (ADR-045); the server enforces the same limits
  // (INTAKE_LIMITS). Quick-add amounts for water during a workout.
  intakeWaterMaxMl: 5000,
  intakeEnergyMaxKcal: 5000,
  intakeWaterQuickAddMl: [250, 500],
  // Energy used in one workout (ADR-086); the server enforces the same limit
  // (SESSION_CALORIES_MAX).
  caloriesMaxKcal: 20000,
  // Interval and circuit blocks (ADR-046); the server enforces the same bounds
  // (SESSION_BLOCK_LIMITS). New blocks start with the default rounds.
  blockRoundsMax: 50,
  blockRoundsDefault: 3,
  blockWorkMinSec: 1,
  blockWorkMaxSec: 3600,
  blockRestMaxSec: 3600,
  blockNameMaxLength: 100,
  blockCircuitMinExercises: 2,
  // Longest note on a session (the plan's notes and the post-workout note); the
  // server enforces the same limit (SESSION_TEXT_LIMITS).
  sessionNoteMaxLength: 1000,
  // Body weight the profile accepts, in kilograms; the server enforces the same range.
  bodyWeightMinKg: 20,
  bodyWeightMaxKg: 400,
  // Points are awarded in the background after completion; the session page checks again until they arrive.
  pointsPendingPollMs: 2_000,
  // GET /exercises accepts at most 100 records per request.
  exerciseCatalogLimit: 100,
  standardQueryStaleMs: 60_000,
  exerciseCatalogStaleMs: 300_000,
} as const;

export const TRAINING_TIME_UNITS = {
  millisecondsPerSecond: 1_000,
  millisecondsPerMinute: 60_000,
  minutesPerHour: 60,
  minutesPerDay: 1_440,
  daysPerWeek: 7,
} as const;
