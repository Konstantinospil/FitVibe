import type React from "react";
import { useMemo, useState } from "react";
import { useUiText } from "../i18n/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { InputControl } from "@fitvibe/ui";
import {
  actionMappingsApi,
  disableMaintenanceMode,
  enableMaintenanceMode,
  getOpsStatus,
  getSystemConfig,
  superadminApi,
  type ActionUiMapping,
} from "../services/api";
import { useAuthStore } from "../store/auth.store";
import { useThemeColors } from "../hooks/useThemeColors";
import { Button } from "../components/ui/Button";

const SettingsPage: React.FC = () => {
  const colors = useThemeColors();
  const t = useUiText();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isSuperadmin = useAuthStore((state) => state.user?.role === "superadmin");
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [sudoPassword, setSudoPassword] = useState("");
  const [search, setSearch] = useState("");
  const [editingAction, setEditingAction] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["action-mappings"],
    queryFn: () => actionMappingsApi.list(),
    enabled: isAuthenticated,
  });

  const { data: systemConfig, isLoading: isSystemConfigLoading } = useQuery({
    queryKey: ["system-config"],
    queryFn: getSystemConfig,
    enabled: isAuthenticated,
  });

  const { data: opsStatus, isLoading: isOpsStatusLoading } = useQuery({
    queryKey: ["admin-ops-status"],
    queryFn: getOpsStatus,
    enabled: isAuthenticated,
    refetchInterval: 30000,
  });

  const updateMutation = useMutation({
    mutationFn: (mapping: { action: string; uiName: string }) => actionMappingsApi.upsert(mapping),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["action-mappings"] });
      setEditingAction(null);
      setEditValue("");
    },
  });

  // Maintenance is the governed control behind read-only mode (issue 305): superadmin only,
  // behind a fresh password re-authentication (sudo). There is no separate read-only switch.
  const maintenanceMutation = useMutation({
    mutationFn: async (nextEnabled: boolean) => {
      await superadminApi.sudo(sudoPassword);
      return nextEnabled
        ? enableMaintenanceMode(maintenanceReason.trim())
        : disableMaintenanceMode();
    },
    onSuccess: () => {
      setSudoPassword("");
      setMaintenanceReason("");
      void queryClient.invalidateQueries({ queryKey: ["system-config"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-ops-status"] });
    },
    onSettled: () => setSudoPassword(""),
  });

  const isReadOnly = systemConfig?.readOnlyMode ?? false;
  const isMaintenance = systemConfig?.maintenanceMode ?? false;
  const clamavEnabled = opsStatus?.backend.clamavEnabled ?? false;
  const clamavHealth = opsStatus?.backend.clamavOk ?? false;
  const canSubmitMaintenance =
    !!sudoPassword &&
    (isMaintenance || !!maintenanceReason.trim()) &&
    !maintenanceMutation.isPending;

  const filteredMappings = useMemo(() => {
    const mappings = data?.mappings ?? [];
    if (!search.trim()) {
      return mappings;
    }
    const lowered = search.toLowerCase();
    return mappings.filter((mapping) => {
      const uiName = mapping.uiName ?? "";
      return (
        mapping.action.toLowerCase().includes(lowered) || uiName.toLowerCase().includes(lowered)
      );
    });
  }, [data, search]);

  const handleEdit = (mapping: ActionUiMapping) => {
    setEditingAction(mapping.action);
    setEditValue(mapping.uiName ?? "");
  };

  const handleSave = (action: string) => {
    if (!editValue.trim()) {
      return;
    }
    updateMutation.mutate({ action, uiName: editValue.trim() });
  };

  const handleCancel = () => {
    setEditingAction(null);
    setEditValue("");
  };

  return (
    <div>
      <h1 className="admin-page-title">{t("settings.title")}</h1>

      <div style={{ marginBottom: "var(--space-xl)" }}>
        <h2 className="admin-section-title">{t("settings.systemControls")}</h2>
        <div
          style={{
            display: "grid",
            gap: "var(--space-md)",
            padding: "var(--space-lg)",
            background: colors.surface,
            borderRadius: "var(--radius-md)",
            border: `var(--control-border-width) solid ${colors.border}`,
          }}
        >
          <div className="flex flex--wrap flex--align-center flex--justify-between flex--gap-md">
            <div>
              <div style={{ color: colors.text, fontWeight: "var(--font-weight-semibold)" }}>
                {t("settings.readOnly")}
              </div>
              <div style={{ color: colors.textSecondary, marginTop: "calc(var(--space-xs) / 2)" }}>
                {t("settings.status", {
                  value: isSystemConfigLoading
                    ? t("common.loading")
                    : isReadOnly
                      ? t("settings.enabled")
                      : t("settings.disabled"),
                })}
              </div>
            </div>
            <div style={{ color: colors.textSecondary, maxWidth: "var(--modal-width-sm)" }}>
              {t("settings.readOnlyHint")}
            </div>
          </div>

          <div className="flex flex--wrap flex--align-center flex--justify-between flex--gap-md">
            <div>
              <div style={{ color: colors.text, fontWeight: "var(--font-weight-semibold)" }}>
                {t("settings.maintenance")}
              </div>
              <div style={{ color: colors.textSecondary, marginTop: "calc(var(--space-xs) / 2)" }}>
                {t("settings.status", {
                  value: isSystemConfigLoading
                    ? t("common.loading")
                    : isMaintenance
                      ? t("settings.enabled")
                      : t("settings.disabled"),
                })}
              </div>
            </div>
            {isSuperadmin ? (
              <form
                style={{
                  display: "grid",
                  gap: "var(--space-xs)",
                  minWidth: "var(--admin-field-width-md)",
                }}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (canSubmitMaintenance) {
                    maintenanceMutation.mutate(!isMaintenance);
                  }
                }}
              >
                {!isMaintenance ? (
                  <InputControl
                    type="text"
                    aria-label={t("settings.maintenanceReason")}
                    placeholder={t("settings.maintenanceReason")}
                    value={maintenanceReason}
                    onChange={(e) => setMaintenanceReason(e.target.value)}
                    maxLength={500}
                  />
                ) : null}
                <InputControl
                  type="password"
                  aria-label={t("privileges.sudoPassword")}
                  placeholder={t("privileges.sudoPassword")}
                  autoComplete="current-password"
                  value={sudoPassword}
                  onChange={(e) => setSudoPassword(e.target.value)}
                />
                <Button
                  type="submit"
                  variant={isMaintenance ? "danger" : "primary"}
                  size="sm"
                  isLoading={maintenanceMutation.isPending}
                  disabled={isSystemConfigLoading || !canSubmitMaintenance}
                >
                  {isMaintenance
                    ? t("settings.disableMaintenance")
                    : t("settings.enableMaintenance")}
                </Button>
                {maintenanceMutation.isError ? (
                  <div role="alert" style={{ color: colors.error }}>
                    {t("settings.maintenanceFailed")}
                  </div>
                ) : null}
              </form>
            ) : (
              <div style={{ color: colors.textSecondary, maxWidth: "var(--modal-width-sm)" }}>
                {t("settings.maintenanceSuperadminOnly")}
              </div>
            )}
          </div>

          <div className="flex flex--wrap flex--align-center flex--justify-between flex--gap-md">
            <div>
              <div style={{ color: colors.text, fontWeight: "var(--font-weight-semibold)" }}>
                {t("settings.clamav")}
              </div>
              <div style={{ color: colors.textSecondary, marginTop: "calc(var(--space-xs) / 2)" }}>
                {t("settings.status", {
                  value: isOpsStatusLoading
                    ? t("common.loading")
                    : clamavEnabled
                      ? t("settings.enabledHealth", {
                          health: clamavHealth ? t("settings.ok") : t("settings.down"),
                        })
                      : t("settings.disabled"),
                })}
              </div>
            </div>
            <div style={{ color: colors.textSecondary, maxWidth: "var(--modal-width-sm)" }}>
              {t("settings.clamavHint")}
            </div>
          </div>
        </div>
      </div>

      <div style={{ marginBottom: "var(--space-xl)" }}>
        <h2 className="admin-section-title">{t("settings.actionLabels")}</h2>
        <InputControl
          type="text"
          placeholder={t("settings.searchActions")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: "var(--space-sm)",
            background: colors.surface,
            border: `var(--control-border-width) solid ${colors.border}`,
            borderRadius: "var(--radius-sm)",
            color: colors.text,
            width: "100%",
            maxWidth: "var(--admin-field-width-lg)",
          }}
        />
      </div>

      {isLoading ? (
        <div style={{ color: colors.text }}>{t("common.loading")}</div>
      ) : error ? (
        <div style={{ color: colors.error, padding: "var(--space-xl)" }}>
          {t("settings.mappingLoadError")} {error instanceof Error ? error.message : String(error)}
        </div>
      ) : filteredMappings.length === 0 ? (
        <div className="admin-empty">{t("settings.noMappings")}</div>
      ) : (
        <div
          style={{
            background: colors.surface,
            borderRadius: "var(--radius-sm)",
            overflowX: "auto",
            border: `var(--control-border-width) solid ${colors.border}`,
          }}
        >
          <table
            className="data-table data-table--padded data-table--lined data-table--headed"
            style={{ minWidth: "var(--admin-table-width-sm)" }}
          >
            <thead>
              <tr>
                <th>{t("settings.action")}</th>
                <th>{t("settings.uiName")}</th>
              </tr>
            </thead>
            <tbody>
              {filteredMappings.map((mapping) => {
                const isEditing = editingAction === mapping.action;
                return (
                  <tr key={mapping.action}>
                    <td>{mapping.action}</td>
                    <td>
                      {isEditing ? (
                        <div className="flex flex--wrap flex--gap-xs">
                          <InputControl
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            style={{
                              padding: "var(--space-xs) var(--space-sm)",
                              background: colors.surface,
                              border: `var(--control-border-width) solid ${colors.border}`,
                              borderRadius: "var(--radius-sm)",
                              color: colors.text,
                              minWidth: "var(--admin-field-width-md)",
                            }}
                          />
                          <Button
                            onClick={() => handleSave(mapping.action)}
                            disabled={updateMutation.isPending}
                            style={{
                              padding: "var(--space-xs) var(--space-md)",
                              background: "var(--color-secondary)",
                              color: colors.text,
                              border: "none",
                              borderRadius: "var(--radius-sm)",
                              cursor: "pointer",
                            }}
                          >
                            {t("settings.save")}
                          </Button>
                          <Button
                            onClick={handleCancel}
                            style={{
                              padding: "var(--space-xs) var(--space-md)",
                              background: "transparent",
                              color: colors.text,
                              border: `var(--control-border-width) solid ${colors.border}`,
                              borderRadius: "var(--radius-sm)",
                              cursor: "pointer",
                            }}
                          >
                            {t("common.cancel")}
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex--align-center flex--gap-sm">
                          <span style={{ color: colors.textSecondary }}>
                            {mapping.uiName || "—"}
                          </span>
                          <Button
                            onClick={() => handleEdit(mapping)}
                            style={{
                              padding: "calc(var(--space-xs) / 2) var(--space-sm)",
                              background: colors.border,
                              color: colors.text,
                              border: "none",
                              borderRadius: "var(--radius-sm)",
                              cursor: "pointer",
                            }}
                          >
                            {t("settings.edit")}
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default SettingsPage;
