/** A second change to the application settings keeps the first one (ADR-080). */
import { v4 as uuidv4 } from "uuid";
import db from "../../../apps/backend/src/db/index.js";
import {
  getRuntimeAppSetting,
  initializeApplicationSettingsRuntime,
} from "../../../apps/backend/src/modules/system/app-settings.runtime.js";
import { getSettingsStatus } from "../../../apps/backend/src/modules/system/app-settings.service.js";
import { createUser } from "../../../apps/backend/src/modules/auth/auth.repository.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { ensureRolesSeeded, truncateAll } from "../../setup/test-helpers.js";

describeWithTestDatabase("Integration: settings revisions", () => {
  let authorId: string;

  const commit = async (revision: number, key: string, value: unknown) => {
    const id = uuidv4();
    await db("app_setting_revisions").insert({
      id,
      revision,
      status: "committed",
      reason: "test",
      created_by: authorId,
      committed_at: new Date(),
    });
    await db("app_setting_revision_items").insert({
      revision_id: id,
      setting_key: key,
      new_value: JSON.stringify(value),
    });
    await db("app_settings_state").where({ id: 1 }).update({ active_revision: revision });
  };
  const reset = async () => {
    await db("app_settings_state")
      .insert({ id: 1, active_revision: 0, loaded_revision: 0, maintenance_enabled: false })
      .onConflict("id")
      .merge();
    await db("app_setting_revisions").del();
  };

  beforeEach(async () => {
    await reset();
    await truncateAll();
    await reset();
    await ensureRolesSeeded();
    authorId = uuidv4();
    await createUser({
      id: authorId,
      username: "settingsadmin",
      display_name: "Settings Admin",
      password_hash: "unused",
      primaryEmail: "settings-admin@example.com",
      emailVerified: true,
      role_code: "superadmin",
      status: "active",
      terms_accepted: true,
      terms_accepted_at: new Date().toISOString(),
      terms_version: null,
    });
  });

  afterAll(async () => {
    await reset();
    await initializeApplicationSettingsRuntime();
    await truncateAll();
  });

  it("combines the values of all committed revisions; the latest wins", async () => {
    await commit(1, "auth.password_min_length", 14);
    await commit(2, "security.global_rate_limit_points", 200);
    await commit(3, "security.global_rate_limit_points", 240);
    // Moved to the legal parameters; an old revision may still name it.
    await commit(4, "privacy.dsr_backup_purge_days", 30);

    await initializeApplicationSettingsRuntime();

    expect(getRuntimeAppSetting("auth.password_min_length")).toBe(14);
    expect(getRuntimeAppSetting("security.global_rate_limit_points")).toBe(240);
    expect((await getSettingsStatus()).values).toMatchObject({
      "auth.password_min_length": 14,
      "security.global_rate_limit_points": 240,
    });
  });
});
