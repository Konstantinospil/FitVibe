import { env } from "../../config/env.js";
import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import {
  getDefaultSettings,
  MOVED_SETTING_KEYS,
  type AppSettingKey,
} from "./app-settings.registry.js";

export interface RuntimeGovernanceState {
  authorityReady: boolean;
  maintenanceEnabled: boolean;
  activeRevision: number;
  loadedRevision: number;
  emergencyReadOnly: boolean;
  settings: Record<string, unknown>;
}

let runtimeState: RuntimeGovernanceState = {
  authorityReady: false,
  maintenanceEnabled: false,
  activeRevision: 0,
  loadedRevision: 0,
  emergencyReadOnly: env.readOnlyMode,
  settings: getDefaultSettings(),
};

export function getRuntimeGovernanceState(): RuntimeGovernanceState {
  return runtimeState;
}

export function getRuntimeAppSetting<T>(key: AppSettingKey): T {
  return runtimeState.settings[key] as T;
}

export function isEffectiveReadOnly(): boolean {
  return (
    !runtimeState.authorityReady ||
    runtimeState.emergencyReadOnly ||
    runtimeState.maintenanceEnabled ||
    runtimeState.activeRevision !== runtimeState.loadedRevision
  );
}

export async function initializeApplicationSettingsRuntime(): Promise<void> {
  const { db } = await import("../../db/connection.js");
  const state = await db("app_settings_state").where({ id: 1 }).first<{
    active_revision: string | number;
    maintenance_enabled: boolean;
  }>();

  if (!state) {
    throw new Error("Application settings authority state is missing");
  }

  const activeRevision = Number(state.active_revision);
  const settings = getDefaultSettings();

  if (activeRevision > 0) {
    const revision = await db("app_setting_revisions")
      .where({ revision: activeRevision, status: "committed" })
      .first<{ id: string }>();

    if (!revision) {
      throw new Error(`Committed application settings revision ${activeRevision} not found`);
    }

    // A revision holds only what it changed, so the values are those of all revisions up
    // to the active one; the latest wins.
    const items = await db("app_setting_revision_items as item")
      .join("app_setting_revisions as revision", "revision.id", "item.revision_id")
      .where("revision.status", "committed")
      .andWhere("revision.revision", "<=", activeRevision)
      .orderBy("revision.revision")
      .select<{ setting_key: string; new_value: unknown }[]>([
        "item.setting_key",
        "item.new_value",
      ]);

    for (const item of items) {
      if (MOVED_SETTING_KEYS.has(item.setting_key)) {
        continue;
      }
      // Historical committed revisions are immutable; cap legacy reset TTL at runtime.
      settings[item.setting_key] =
        item.setting_key === "auth.password_reset_ttl_minutes"
          ? Math.min(Number(item.new_value), AUTH_SECURITY_POLICY.passwordReset.maxTtlMinutes)
          : item.new_value;
    }
  }

  await db("app_settings_state").where({ id: 1 }).update({
    loaded_revision: activeRevision,
    updated_at: db.fn.now(),
  });

  runtimeState = {
    authorityReady: true,
    maintenanceEnabled: Boolean(state.maintenance_enabled),
    activeRevision,
    loadedRevision: activeRevision,
    emergencyReadOnly: env.readOnlyMode,
    settings,
  };
}

export function setRuntimeMaintenance(enabled: boolean): void {
  runtimeState = { ...runtimeState, maintenanceEnabled: enabled };
}

export function setPersistedActiveRevision(revision: number): void {
  runtimeState = { ...runtimeState, activeRevision: revision };
}
