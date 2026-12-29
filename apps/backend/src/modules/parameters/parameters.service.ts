import crypto from "node:crypto";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { assertFreshPrivilegedTotp } from "../admin/superadmin.service.js";
import {
  isParameterKey,
  PARAMETER_KEYS,
  PARAMETER_ORDER,
  PARAMETER_REGISTRY,
  parameterSchema,
  type ParameterKey,
} from "./parameters.registry.js";
import {
  cancelScheduledChange,
  insertParameterVersions,
  listParameterVersions,
  lockParameters,
  type ParameterVersionRow,
} from "./parameters.repository.js";
import { loadParameters, parameterValuesAt } from "./parameters.runtime.js";

interface Actor {
  userId: string;
  totpCode: string;
  requestId?: string | null;
}

/** Everything the Backoffice shows: values with their limits, planned and past changes. */
export async function getParameterOverview(now: Date = new Date()) {
  const versions = await listParameterVersions();
  const values = parameterValuesAt(versions, now);
  const authorIds = [...new Set(versions.flatMap(({ created_by }) => created_by ?? []))];
  const authors = new Map(
    (
      await db("profiles")
        .whereIn("user_id", authorIds)
        .select<Array<{ user_id: string; alias: string | null }>>("user_id", "alias")
    ).map(({ user_id, alias }) => [user_id, alias]),
  );
  return {
    parameters: PARAMETER_KEYS.map((key) => ({
      key,
      ...PARAMETER_REGISTRY[key],
      value: values[key],
    })),
    changes: versions
      .map((version) => ({
        changeId: version.change_id,
        key: version.parameter_key,
        value: version.value,
        effectiveAt: version.effective_at.toISOString(),
        createdAt: version.created_at.toISOString(),
        createdBy: version.created_by === null ? null : (authors.get(version.created_by) ?? null),
        reason: version.reason,
        status:
          version.canceled_at !== null
            ? "canceled"
            : version.effective_at > now
              ? "scheduled"
              : "applied",
      }))
      .reverse(),
  };
}

function parseChanges(changes: Record<string, unknown>): Map<ParameterKey, string | number> {
  const parsed = new Map<ParameterKey, string | number>();
  for (const [key, value] of Object.entries(changes)) {
    if (!isParameterKey(key)) {
      throw new HttpError(400, "PARAMETER_UNKNOWN", `Unknown parameter ${key}`);
    }
    const result = parameterSchema(key).safeParse(value);
    if (!result.success) {
      throw new HttpError(400, "PARAMETER_INVALID", `Invalid value for ${key}`, { key });
    }
    parsed.set(key, result.data);
  }
  if (parsed.size === 0) {
    throw new HttpError(400, "PARAMETER_CHANGES_REQUIRED", "At least one change is required");
  }
  return parsed;
}

/** The values must fit together now and at the start of every planned change. */
function assertConsistent(versions: ParameterVersionRow[], now: Date): void {
  const moments = [now, ...versions.map(({ effective_at }) => effective_at)].filter(
    (moment) => moment >= now,
  );
  for (const moment of moments) {
    const values = parameterValuesAt(versions, moment);
    for (const [lower, upper] of PARAMETER_ORDER) {
      if (values[lower] > values[upper]) {
        throw new HttpError(
          409,
          "PARAMETER_CONFLICT",
          `${lower} may not be greater than ${upper} (from ${moment.toISOString()})`,
          { lower, upper },
        );
      }
    }
  }
}

export async function changeParameters(
  input: { changes: Record<string, unknown>; reason: string; effectiveAt?: string },
  actor: Actor,
): Promise<{ changeId: string }> {
  const changes = parseChanges(input.changes);
  const now = new Date();
  const effectiveAt = input.effectiveAt ? new Date(input.effectiveAt) : now;
  if (effectiveAt < now) {
    throw new HttpError(400, "PARAMETER_START_IN_PAST", "A change can't start in the past");
  }
  await assertFreshPrivilegedTotp(actor.userId, actor.totpCode);

  const changeId = crypto.randomUUID();
  await db.transaction(async (trx) => {
    await lockParameters(trx);
    const before = parameterValuesAt(await listParameterVersions(trx), effectiveAt);
    const changed = [...changes].filter(([key, value]) => before[key] !== value);
    if (changed.length === 0) {
      throw new HttpError(409, "PARAMETER_UNCHANGED", "These values already apply");
    }
    await insertParameterVersions(
      changed.map(([key, value]) => ({
        change_id: changeId,
        parameter_key: key,
        value,
        effective_at: effectiveAt,
        created_at: now,
        created_by: actor.userId,
        reason: input.reason,
      })),
      trx,
    );
    assertConsistent(await listParameterVersions(trx), now);
    await trx("audit_log").insert({
      id: crypto.randomUUID(),
      actor_user_id: actor.userId,
      entity_type: "parameter",
      entity_id: changeId,
      action: "parameters_changed",
      outcome: "success",
      request_id: actor.requestId ?? null,
      metadata: {
        reason: input.reason,
        effectiveAt: effectiveAt.toISOString(),
        changes: changed.map(([key, value]) => ({ key, oldValue: before[key], newValue: value })),
      },
      created_at: now,
    });
  });
  await loadParameters();
  return { changeId };
}

export async function cancelParameterChange(changeId: string, actor: Actor): Promise<void> {
  await assertFreshPrivilegedTotp(actor.userId, actor.totpCode);
  const now = new Date();
  await db.transaction(async (trx) => {
    await lockParameters(trx);
    if ((await cancelScheduledChange(changeId, now, trx)) === 0) {
      throw new HttpError(404, "PARAMETER_CHANGE_NOT_FOUND", "No planned change with this ID");
    }
    assertConsistent(await listParameterVersions(trx), now);
    await trx("audit_log").insert({
      id: crypto.randomUUID(),
      actor_user_id: actor.userId,
      entity_type: "parameter",
      entity_id: changeId,
      action: "parameter_change_canceled",
      outcome: "success",
      request_id: actor.requestId ?? null,
      metadata: {},
      created_at: now,
    });
  });
  await loadParameters();
}
