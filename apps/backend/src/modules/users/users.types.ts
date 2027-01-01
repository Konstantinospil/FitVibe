import type {
  BodyWeightUnit,
  LoadUnit,
  MeasurementSystem,
  SessionVisibility,
  UserLanguage,
  UserPreferences as SharedUserPreferences,
  UpdateUserPreferences as SharedUpdateUserPreferences,
  UserStatus as SharedUserStatus,
} from "@fitvibe/contracts";

export type UserStatus = SharedUserStatus;

/** Units an athlete can choose for weights (ADR-087); the database checks the same lists. */
export const BODY_WEIGHT_UNITS = ["kg", "lb", "st"] as const satisfies readonly BodyWeightUnit[];
export const LOAD_UNITS = ["kg", "lb"] as const satisfies readonly LoadUnit[];

// General admin user creation must not grant privileged administrative roles.
// Admin/superadmin assignments use the dedicated privileged role workflow.
export const ADMIN_CREATABLE_ROLES = ["athlete", "coach", "support"] as const;
export type AdminCreatableRole = (typeof ADMIN_CREATABLE_ROLES)[number];

export const USER_STATUSES = [
  "pending_verification",
  "active",
  "suspended",
  "banned",
  "pending_deletion",
  "deleted",
] as const satisfies readonly UserStatus[];

export interface UserContact {
  id: string;
  type: "email" | "phone";
  value: string;
  isPrimary: boolean;
  isRecovery: boolean;
  isVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export interface UserAvatar {
  url: string;
  mimeType: string | null;
  bytes: number | null;
  updatedAt: string | null;
}

export interface UserSafe {
  id: string;
  username: string;
  displayName: string;
  locale: string;
  preferredLang: UserLanguage;
  defaultVisibility: SessionVisibility;
  units: MeasurementSystem;
  role: string;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
  primaryEmail: string | null;
  phoneNumber: string | null;
  avatar: UserAvatar | null;
}

export interface UserDetail extends UserSafe {
  contacts: UserContact[];
  profile?: {
    alias: string | null;
    bio: string | null;
    weight: number | null;
    weightUnit: string | null;
    fitnessLevel: string | null;
    trainingFrequency: string | null;
    /**
     * `YYYY-MM-DD`, or null when the account has none. Only in the account
     * owner's own responses (`/users/me`), never in another user's or an
     * admin's view (ADR-056 §6).
     */
    dateOfBirth?: string | null;
    /**
     * Whether adults-only features are open to the owner today (FR-017), so the
     * app offers none that the server would refuse. Same visibility as above.
     */
    isAdult?: boolean;
  };
}

export interface PrivacySettings {
  defaultVisibility: SessionVisibility;
  allowFollowers: boolean;
  showEmail: boolean;
  showWeight: boolean;
  showFitnessLevel: boolean;
  /** Appear on leaderboards to others (ADR-048); off by default. */
  showOnLeaderboard: boolean;
}

export interface UpdatePrivacyDTO {
  defaultVisibility?: SessionVisibility;
  allowFollowers?: boolean;
  showEmail?: boolean;
  showWeight?: boolean;
  showFitnessLevel?: boolean;
  showOnLeaderboard?: boolean;
}

export type UserPreferences = SharedUserPreferences;

export type UpdatePreferencesDTO = SharedUpdateUserPreferences;

export interface UpdateProfileDTO {
  username?: string;
  displayName?: string;
  bio?: string;
  alias?: string;
  weight?: number;
  weightUnit?: "kg" | "lb";
  fitnessLevel?: "beginner" | "intermediate" | "advanced" | "elite";
  trainingFrequency?: "rarely" | "1_2_per_week" | "3_4_per_week" | "5_plus_per_week";
}

export interface CreateUserDTO {
  username: string;
  displayName: string;
  email: string;
  password: string;
  role: AdminCreatableRole;
  locale?: string;
  preferredLang?: UserLanguage;
  status?: UserStatus;
}

export interface ContactUpsertDTO {
  type: "email" | "phone";
  value: string;
  isPrimary?: boolean;
  isRecovery?: boolean;
}

export interface ChangePasswordDTO {
  currentPassword: string;
  newPassword: string;
}

export interface UserDataExportBundle {
  meta: {
    schemaVersion: string;
    exportedAt: string;
    recordCounts: Record<string, number>;
    /** Explains purposes, recipients, storage periods and rights (GDPR Article 15). */
    privacyPolicyUrl: string;
  };
  user: Record<string, unknown>;
  profile: Record<string, unknown> | null;
  contacts: Record<string, unknown>[];
  metrics: {
    bio: Record<string, unknown>[];
    perf: Record<string, unknown>[];
    consents: Record<string, unknown>[];
    /** Measurements the athlete chose to track. */
    selections: { bio: Record<string, unknown>[]; perf: Record<string, unknown>[] };
  };
  /** FR-018: Journal entries and fasts. */
  dailyTracking: {
    journal: Record<string, unknown>[];
    fasts: Record<string, unknown>[];
    consents: Record<string, unknown>[];
  };
  social: {
    followers: Record<string, unknown>[];
    following: Record<string, unknown>[];
    blocks: Record<string, unknown>[];
    shareLinks: Record<string, unknown>[];
  };
  exercises: {
    personal: Record<string, unknown>[];
    plans: Record<string, unknown>[];
    personalRecords: Record<string, unknown>[];
  };
  sessions: {
    items: Record<string, unknown>[];
    exercises: Record<string, unknown>[];
    plannedExercises: Record<string, unknown>[];
    sets: Record<string, unknown>[];
    /** ADR-046: interval and circuit blocks. */
    blocks: Record<string, unknown>[];
    /** ADR-045: water and food energy recorded with workouts. */
    intake: Record<string, unknown>[];
    /** ADR-052: workouts saved from the user's sessions. */
    workouts: Record<string, unknown>[];
    /** ADR-081: training programs, with their variants, phases and sessions. */
    programs: {
      items: Record<string, unknown>[];
      variants: Record<string, unknown>[];
      phases: Record<string, unknown>[];
      sessions: Record<string, unknown>[];
    };
  };
  points: {
    total: number;
    history: Record<string, unknown>[];
    /** Earlier values of points that were recalculated. */
    revisions: Record<string, unknown>[];
  };
  badges: Record<string, unknown>[];
  vibe: {
    levels: Record<string, unknown>[];
    changes: Record<string, unknown>[];
  };
  feed: {
    items: Record<string, unknown>[];
    nods: Record<string, unknown>[];
    comments: Record<string, unknown>[];
    bookmarks: Record<string, unknown>[];
    reports: Record<string, unknown>[];
  };
  twoFactor: {
    isEnabled: boolean;
    isVerified: boolean;
    recoveryEmail: string | null;
    recoveryPhone: string | null;
    enabledAt: string | null;
    lastUsedAt: string | null;
  };
  /** The account itself: accepted legal texts, sign-ins, own actions, messages to FitVibe. */
  account: {
    legalAcceptances: Record<string, unknown>[];
    signIns: Record<string, unknown>[];
    activity: Record<string, unknown>[];
    contactMessages: Record<string, unknown>[];
    vibeformPreferences: Record<string, unknown> | null;
  };
  media: Record<string, unknown>[];
  stateHistory: Record<string, unknown>[];
}
