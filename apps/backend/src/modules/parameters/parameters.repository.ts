import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import type { ParameterKey } from "./parameters.registry.js";

const VERSIONS_TABLE = "parameter_versions";

export interface ParameterVersionRow {
  id: string;
  /** Values saved together share it. */
  change_id: string;
  parameter_key: string;
  value: string | number;
  effective_at: Date;
  created_at: Date;
  created_by: string | null;
  reason: string;
  canceled_at: Date | null;
}

/** Every version, the earliest start first; of two with the same start, the later one wins. */
export async function listParameterVersions(
  trx?: Knex.Transaction,
): Promise<ParameterVersionRow[]> {
  return (trx ?? db)<ParameterVersionRow>(VERSIONS_TABLE)
    .select("*")
    .orderBy("effective_at")
    .orderBy("created_at");
}

/** Lets changes run one after the other, until the transaction ends. */
export async function lockParameters(trx: Knex.Transaction): Promise<void> {
  await trx.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [VERSIONS_TABLE]);
}

export async function insertParameterVersions(
  versions: Array<{
    change_id: string;
    parameter_key: ParameterKey;
    value: string | number;
    effective_at: Date;
    created_at: Date;
    created_by: string;
    reason: string;
  }>,
  trx: Knex.Transaction,
): Promise<void> {
  await trx(VERSIONS_TABLE).insert(
    versions.map((version) => ({ ...version, value: JSON.stringify(version.value) })),
  );
}

/** Cancels a change that hasn't started; returns how many values it held. */
export async function cancelScheduledChange(
  changeId: string,
  now: Date,
  trx: Knex.Transaction,
): Promise<number> {
  return trx(VERSIONS_TABLE)
    .where({ change_id: changeId })
    .whereNull("canceled_at")
    .where("effective_at", ">", now)
    .update({ canceled_at: now });
}
