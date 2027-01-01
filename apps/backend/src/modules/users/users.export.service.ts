import { USER_CONSENTS_TABLE } from "../consent/tracking-consent.repository.js";
import {
  findPhases,
  findSessions,
  PROGRAM_VARIANTS_TABLE,
  PROGRAMS_TABLE,
} from "../programs/programs.repository.js";
import { SHARE_LINKS_TABLE } from "../share-links/share-links.repository.js";
import { FASTS_TABLE } from "../fasts/fasts.repository.js";
import { JOURNAL_TABLE } from "../journal/journal.repository.js";
import path from "node:path";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { db } from "../../db/connection.js";
import { findStorageObjectPath } from "../../services/mediaStorage.service.js";
import type { ArchiveFile } from "./user-data-archive.service.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import type { ContactRow, UserRow, ProfileRow } from "./users.repository.js";
import type { UserDataExportBundle } from "./users.types.js";
import { INTAKE_TABLE, SESSION_BLOCKS_TABLE } from "../sessions/sessions.repository.js";

/**
 * Tables that refer to a user but are left out of the export, and why (ADR-076). A
 * test compares this list with the database, so a new table can't be forgotten.
 */
export const TABLES_NOT_EXPORTED: Readonly<Record<string, string>> = {
  auth_tokens: "secret: only hashes of one-time links",
  backup_codes: "secret: only hashes of sign-in codes",
  pending_2fa_sessions: "secret: sign-ins that wait for the second step",
  privileged_totp_uses: "secret: used administrator codes",
  refresh_tokens: "secret: only hashes; the sign-ins are exported from auth_sessions",
  sudo_grants: "secret: short-lived administrator permissions",
  user_password_history: "secret: only hashes of earlier passwords",
  idempotency_keys: "technical: copies of recent answers, deleted after a day",
  user_2fa_invitations: "technical: whether a hint was closed",
  user_gamification_projection_state: "technical: whether points must be recalculated",
  app_setting_revisions: "work of an administrator; their own actions are in the activity",
  app_settings_state: "work of an administrator; their own actions are in the activity",
  blacklist: "work of an administrator; their own actions are in the activity",
  legal_document_versions: "work of an administrator; their own actions are in the activity",
  legal_draft_revisions: "work of a legal officer; their own actions are in the activity",
  parameter_versions: "work of a legal officer; their own actions are in the activity",
  translations: "work of an administrator; their own actions are in the activity",
};

type SessionRow = { id: string; owner_id: string };
type SessionExerciseRow = { id: string; session_id: string };
type GenericRow = Record<string, unknown>;
type UserPointRow = { id: string; user_id: string; points: number | string; awarded_at?: string };
type BadgeRow = { id: string; user_id: string; badge_type: string; awarded_at: string };
type MediaRow = {
  id: string;
  owner_id: string;
  target_type: string;
  target_id: string;
  storage_key: string;
  file_url: string;
  mime_type: string | null;
  media_type: string | null;
  bytes: number | null;
  created_at: string;
  taken_on: string | null;
};
type TwoFactorRow = {
  is_enabled: boolean;
  is_verified: boolean;
  recovery_email: string | null;
  recovery_phone: string | null;
  enabled_at: string | null;
  last_used_at: string | null;
};
type UserStateHistoryRow = {
  id: string;
  user_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  changed_at: string;
};

/** Where the image is inside the archive, for example `media/body_progress/<id>.jpg`. */
const archivePath = (row: MediaRow) =>
  `media/${row.target_type}/${row.id}${path.extname(row.storage_key)}`;

/** The athlete's images to put next to the JSON; one whose file is missing is left out. */
export async function collectUserMediaFiles(userId: string): Promise<ArchiveFile[]> {
  const rows = await db<MediaRow>("media").where({ owner_id: userId }).orderBy("created_at", "asc");
  const files = await Promise.all(
    rows.map(async (row) => ({
      name: archivePath(row),
      path: await findStorageObjectPath(row.storage_key),
    })),
  );
  return files.flatMap(({ name, path: filePath }) => {
    if (filePath === null) {
      logger.warn({ name }, "[data-export] image file is missing");
      return [];
    }
    return [{ name, path: filePath }];
  });
}

function cloneExportRows<T extends object>(rows: T[]): Array<{ [K in keyof T]: T[K] }> {
  return rows.map((row) => ({ ...row }));
}

export async function collectUserData(userId: string): Promise<UserDataExportBundle> {
  await insertAudit({
    actorUserId: userId,
    entityType: "users",
    action: "data_export_requested",
    entityId: userId,
  });

  const user = await db<UserRow>("users")
    .leftJoin("profiles", "profiles.user_id", "users.id")
    .select<UserRow[]>("users.*", db.raw("profiles.alias as username"))
    .where("users.id", userId)
    .first<UserRow>();
  if (!user) {
    throw new HttpError(404, "USER_NOT_FOUND", "USER_NOT_FOUND");
  }

  const contacts = (await db("user_contacts").where({
    user_id: userId,
  })) as unknown as ContactRow[];
  const profileRow = await db<ProfileRow>("profiles")
    .where({ user_id: userId })
    .first<ProfileRow>();
  const profile = profileRow
    ? {
        user_id: profileRow.user_id,
        alias: profileRow.alias,
        bio: profileRow.bio,
        avatar_asset_id: profileRow.avatar_asset_id,
        date_of_birth: profileRow.date_of_birth,
        gender_code: profileRow.gender_code,
        visibility: profileRow.visibility,
        fitness_level_code: profileRow.fitness_level_code,
        training_frequency: profileRow.training_frequency,
        created_at: profileRow.created_at,
        updated_at: profileRow.updated_at,
      }
    : null;

  const [
    bioValues,
    perfValues,
    consents,
    sessions,
    plans,
    exercises,
    pointsHistory,
    badges,
    followers,
    following,
    blocks,
    personalRecords,
    vibeLevels,
    vibeChanges,
    feedItems,
    feedNods,
    feedComments,
    bookmarks,
    reports,
    workouts,
    programs,
    journal,
    fasts,
    trackingConsents,
    shareLinks,
    twoFactorSettings,
    pointsRevisions,
    bioSelections,
    perfSelections,
    legalAcceptances,
    signIns,
    vibeformPreferences,
    contactMessages,
    activity,
  ] = await Promise.all([
    db<GenericRow>("bio_attribute_values").where({ user_id: userId }).orderBy("measured_at", "asc"),
    db<GenericRow>("perf_attribute_values")
      .where({ user_id: userId })
      .orderBy("measured_at", "asc"),
    db<GenericRow>("cookie_consents").where({ user_id: userId }).orderBy("consent_given_at", "asc"),
    db<SessionRow>("sessions").where({ owner_id: userId }),
    db<GenericRow>("plans").where({ user_id: userId }),
    db<GenericRow>("exercises").where({ owner_id: userId }),
    db<UserPointRow>("user_points").where({ user_id: userId }).orderBy("awarded_at", "asc"),
    db<BadgeRow>("badges").where({ user_id: userId }).orderBy("awarded_at", "asc"),
    db<GenericRow>("followers").where({ following_id: userId }).orderBy("created_at", "asc"),
    db<GenericRow>("followers").where({ follower_id: userId }).orderBy("created_at", "asc"),
    // Only the athlete's own blocks: nobody learns that someone blocked them (US-3.10).
    db<GenericRow>("user_blocks").where({ blocker_id: userId }).orderBy("created_at", "asc"),
    db<GenericRow>("personal_records").where({ user_id: userId }).orderBy("achieved_at", "asc"),
    db<GenericRow>("user_domain_vibe_levels").where({ user_id: userId }),
    db<GenericRow>("vibe_level_changes").where({ user_id: userId }).orderBy("created_at", "asc"),
    db<GenericRow>("feed_items").where({ owner_id: userId }).orderBy("created_at", "asc"),
    db<GenericRow>("feed_nods").where({ user_id: userId }),
    db<GenericRow>("feed_comments").where({ user_id: userId }),
    db<GenericRow>("session_bookmarks").where({ user_id: userId }),
    db<GenericRow>("feed_reports").where({ reporter_id: userId }),
    db<GenericRow>("workout_templates").where({ owner_id: userId }).orderBy("created_at", "asc"),
    db<GenericRow>(PROGRAMS_TABLE).where({ owner_id: userId }).orderBy("created_at", "asc"),
    // FR-018. The day as text: a date column would be read in the server's time zone.
    db<GenericRow>(JOURNAL_TABLE)
      .where({ user_id: userId })
      .orderBy(`${JOURNAL_TABLE}.entry_date`, "asc")
      .select("*", db.raw("to_char(entry_date, 'YYYY-MM-DD') AS entry_date")),
    db<GenericRow>(FASTS_TABLE).where({ user_id: userId }).orderBy("started_at", "asc"),
    db<GenericRow>(USER_CONSENTS_TABLE).where({ user_id: userId }).orderBy("given_at", "asc"),
    db<GenericRow>(SHARE_LINKS_TABLE).where({ owner_id: userId }).orderBy("created_at", "asc"),
    // Without the secret that creates the codes.
    db<TwoFactorRow>("user_2fa_settings")
      .where("user_id", userId)
      .select(
        "is_enabled",
        "is_verified",
        "recovery_email",
        "recovery_phone",
        "enabled_at",
        "last_used_at",
      )
      .first(),
    db<GenericRow>("points_event_revisions").where({ user_id: userId }).orderBy("revised_at"),
    db<GenericRow>("bio_attribute_selections").where({ user_id: userId }).orderBy("created_at"),
    db<GenericRow>("perf_attribute_selections").where({ user_id: userId }).orderBy("created_at"),
    db<GenericRow>("legal_document_acceptances").where({ user_id: userId }).orderBy("accepted_at"),
    // Not the session's identifier: a sign-in is recognised by it.
    db<GenericRow>("auth_sessions")
      .where({ user_id: userId })
      .orderBy("created_at")
      .select("user_agent", "ip", "created_at", "last_active_at", "expires_at", "revoked_at"),
    db<GenericRow>("user_vibeform_preferences").where({ user_id: userId }).first(),
    db<GenericRow>("contact_messages")
      .where({ user_id: userId })
      .orderBy("created_at")
      .select("id", "email", "topic", "message", "created_at", "responded_at", "response"),
    // Not the metadata: it can name other people.
    db<GenericRow>("audit_log")
      .where({ actor_user_id: userId })
      .orderBy("created_at")
      .select("action", "entity_type", "entity_id", "outcome", "created_at"),
  ]);
  const metrics = {
    bio: bioValues as unknown as GenericRow[],
    perf: perfValues as unknown as GenericRow[],
    consents: consents as unknown as GenericRow[],
  };

  const sessionIds = sessions.map((session) => session.id);
  const totalPoints = pointsHistory.reduce((sum, record) => sum + Number(record.points ?? 0), 0);

  const [sessionExercises, exerciseSets, sessionIntake, sessionBlocks, plannedExercises] =
    await Promise.all([
      sessionIds.length
        ? db<SessionExerciseRow>("session_exercises").whereIn("session_id", sessionIds)
        : Promise.resolve([]),
      sessionIds.length
        ? db<GenericRow>("exercise_sets")
            .join("session_exercises", "session_exercises.id", "exercise_sets.session_exercise_id")
            .whereIn("session_exercises.session_id", sessionIds)
            .select("exercise_sets.*")
        : Promise.resolve([]),
      // ADR-045: water and food energy recorded with workouts.
      sessionIds.length
        ? db<GenericRow>(INTAKE_TABLE).whereIn("session_id", sessionIds).orderBy("recorded_at")
        : Promise.resolve([]),
      // ADR-046: interval and circuit blocks; members carry session_exercises.block_id.
      sessionIds.length
        ? db<GenericRow>(SESSION_BLOCKS_TABLE).whereIn("session_id", sessionIds)
        : Promise.resolve([]),
      sessionIds.length
        ? db<GenericRow>("planned_exercise_attributes as planned")
            .join("session_exercises", "session_exercises.id", "planned.session_exercise_id")
            .whereIn("session_exercises.session_id", sessionIds)
            .select("planned.*")
        : Promise.resolve([]),
    ]);

  const programIds = programs.map((program) => program.id as string);
  const programVariants = await db<GenericRow>(PROGRAM_VARIANTS_TABLE)
    .whereIn("program_id", programIds)
    .orderBy(["program_id", "order_index"]);
  const programVariantIds = programVariants.map((variant) => variant.id as string);
  const [programPhases, programSessions] = await Promise.all([
    findPhases(programVariantIds),
    findSessions(programVariantIds),
  ]);

  const mediaRows = await db<MediaRow>("media")
    .where({ owner_id: userId })
    .orderBy("created_at", "asc")
    .select<MediaRow[]>("*", db.raw("to_char(taken_on, 'YYYY-MM-DD') AS taken_on"));
  const media = mediaRows.map((row) => ({
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    storageKey: row.storage_key,
    fileUrl: row.file_url,
    mimeType: row.mime_type,
    mediaType: row.media_type,
    bytes: row.bytes ?? null,
    createdAt: row.created_at,
    takenOn: row.taken_on,
    archivePath: archivePath(row),
  }));

  const stateHistory = await db<UserStateHistoryRow>("user_state_history")
    .where({ user_id: userId })
    .orderBy("changed_at", "asc");

  const userRecord: Record<string, unknown> = { ...user };
  delete userRecord.password_hash;
  if (!("primary_email" in userRecord)) {
    const primaryContact = contacts.find(
      (contact) => contact.type === "email" && contact.is_primary,
    );
    if (primaryContact) {
      userRecord.primary_email = primaryContact.value;
    }
  }

  const recordCounts: Record<string, number> = {
    contacts: contacts.length,
    sessions: sessions.length,
    sessionExercises: sessionExercises.length,
    sessionSets: exerciseSets.length,
    plans: plans.length,
    workouts: workouts.length,
    programs: programs.length,
    personalExercises: exercises.length,
    personalRecords: personalRecords.length,
    journal: journal.length,
    fasts: fasts.length,
    trackingConsents: trackingConsents.length,
    metrics: metrics.bio.length + metrics.perf.length + metrics.consents.length,
    pointsHistory: pointsHistory.length,
    badges: badges.length,
    vibeLevels: vibeLevels.length,
    vibeChanges: vibeChanges.length,
    feedItems: feedItems.length,
    media: media.length,
    followers: followers.length,
    following: following.length,
    blocks: blocks.length,
    shareLinks: shareLinks.length,
    stateHistory: stateHistory.length,
    legalAcceptances: legalAcceptances.length,
    signIns: signIns.length,
    contactMessages: contactMessages.length,
    activity: activity.length,
  };

  await insertAudit({
    actorUserId: userId,
    entityType: "users",
    action: "data_export_completed",
    entityId: userId,
    metadata: { recordCounts },
  });

  return {
    meta: {
      schemaVersion: "2.3.0",
      exportedAt: new Date().toISOString(),
      recordCounts,
      // Why the data is processed, who receives it, how long it is kept and which
      // rights the athlete has (GDPR Article 15(1)).
      privacyPolicyUrl: `${env.frontendUrl}/privacy`,
    },
    user: { ...userRecord },
    profile,
    contacts: cloneExportRows(contacts),
    metrics: {
      bio: cloneExportRows(metrics.bio),
      perf: cloneExportRows(metrics.perf),
      consents: cloneExportRows(metrics.consents),
      selections: { bio: bioSelections, perf: perfSelections },
    },
    dailyTracking: { journal, fasts, consents: trackingConsents },
    social: {
      followers,
      following,
      blocks,
      shareLinks,
    },
    exercises: {
      personal: exercises,
      plans,
      personalRecords,
    },
    sessions: {
      items: sessions,
      exercises: sessionExercises,
      plannedExercises,
      sets: exerciseSets,
      blocks: sessionBlocks,
      intake: sessionIntake,
      workouts,
      programs: {
        items: programs,
        variants: programVariants,
        phases: cloneExportRows(programPhases),
        sessions: cloneExportRows(programSessions),
      },
    },
    points: {
      total: totalPoints,
      history: pointsHistory,
      revisions: pointsRevisions,
    },
    badges,
    vibe: {
      levels: vibeLevels,
      changes: vibeChanges,
    },
    feed: {
      items: feedItems,
      nods: feedNods,
      comments: feedComments,
      bookmarks,
      reports,
    },
    twoFactor: {
      isEnabled: Boolean(twoFactorSettings?.is_enabled),
      isVerified: Boolean(twoFactorSettings?.is_verified),
      recoveryEmail: twoFactorSettings?.recovery_email ?? null,
      recoveryPhone: twoFactorSettings?.recovery_phone ?? null,
      enabledAt: twoFactorSettings?.enabled_at ?? null,
      lastUsedAt: twoFactorSettings?.last_used_at ?? null,
    },
    account: {
      legalAcceptances,
      signIns,
      activity,
      contactMessages,
      vibeformPreferences: vibeformPreferences ?? null,
    },
    media,
    stateHistory,
  };
}
