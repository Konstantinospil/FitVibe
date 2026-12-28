import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useUiText, translate } from "../i18n/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  auditLogsApi,
  actionMappingsApi,
  type AuditLogEntry,
  type AuditLogSeverity,
} from "../services/api";
import { useAuthStore } from "../store/auth.store";
import { useThemeColors } from "../hooks/useThemeColors";
import { Button } from "../components/ui/Button";
import { InputControl, SelectControl } from "@fitvibe/ui";

const severityOptions: AuditLogSeverity[] = ["info", "warning", "error", "critical"];

const severityColors: Record<AuditLogSeverity, string> = {
  info: "var(--color-info-text)",
  warning: "var(--color-warning-text)",
  error: "var(--color-danger)",
  critical: "var(--vibe-explosivity)",
};

function toIsoDate(value: string): string | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  return parsed.toISOString();
}

function formatAction(action: string): string {
  return action
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const actionLabelMap: Record<string, string> = {
  "auth.login": "audit.userLogin",
  "auth.refresh": "audit.sessionRefresh",
  profile_update: "audit.profileUpdated",
};

const entityLabelMap: Record<string, string> = {
  auth: "audit.authentication",
  users: "audit.users",
};

const fieldLabelMap: Record<string, string> = {
  display_name: "audit.displayName",
  fitness_level: "audit.fitnessLevel",
  training_frequency: "audit.trainingFrequency",
  weight: "audit.weight",
  alias: "audit.alias",
};

const metadataLabelMap: Record<string, string> = {
  ip: "audit.ip",
  requestId: "audit.requestId",
  sessionId: "audit.sessionId",
  userAgent: "audit.userAgent",
  previousTokenId: "audit.previousToken",
};

function formatMetadataValue(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (value === undefined) {
    return "—";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return translate("audit.unserializable");
  }
}

function formatLabel(value: string, map: Record<string, string>): string {
  return map[value] ? translate(map[value]) : formatAction(value);
}

function getChangeList(metadata: Record<string, unknown> | null): Array<{
  field: string;
  oldValue: unknown;
  nextValue: unknown;
}> {
  if (!metadata || typeof metadata !== "object") {
    return [];
  }
  const changes = metadata.changes;
  if (!changes || typeof changes !== "object") {
    return [];
  }
  return Object.entries(changes as Record<string, unknown>)
    .map(([field, value]) => {
      if (!value || typeof value !== "object") {
        return null;
      }
      const record = value as { old?: unknown; next?: unknown };
      return {
        field,
        oldValue: record.old,
        nextValue: record.next,
      };
    })
    .filter((item): item is { field: string; oldValue: unknown; nextValue: unknown } => !!item);
}

function buildSummary(log: AuditLogEntry, getActionLabel: (action: string) => string): string {
  if (log.action === "profile_update") {
    const changes = getChangeList(log.metadata);
    if (changes.length) {
      const fields = changes.map((change) => formatLabel(change.field, fieldLabelMap)).join(", ");
      return translate("audit.profileChanges", { fields });
    }
    return translate("audit.profileUpdated");
  }
  if (log.action === "auth.login") {
    return translate("audit.signedIn");
  }
  if (log.action === "auth.refresh") {
    return translate("audit.refreshed");
  }
  return getActionLabel(log.action);
}

const AuditLogsPage: React.FC = () => {
  const t = useUiText();
  const severityLabel = (severity: AuditLogSeverity) =>
    t(severity === "error" ? "audit.errorSeverity" : `audit.${severity}`);
  const colors = useThemeColors();
  const [page, setPage] = useState(0);
  const [severityFilter, setSeverityFilter] = useState<AuditLogSeverity | "all">("all");
  const [resolvedFilter, setResolvedFilter] = useState<"all" | "resolved" | "unresolved">("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [actionFilter, setActionFilter] = useState<string[]>([]);
  const [requestIdFilter, setRequestIdFilter] = useState("");
  const [requestIdInput, setRequestIdInput] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [selectedLogIds, setSelectedLogIds] = useState<Set<string>>(new Set());
  const limit = 50;
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const createdFromIso = useMemo(() => toIsoDate(createdFrom), [createdFrom]);
  const createdToIso = useMemo(() => toIsoDate(createdTo), [createdTo]);
  const normalizedActionFilter = useMemo(() => [...actionFilter].sort(), [actionFilter]);

  const resolvedValue =
    resolvedFilter === "resolved" ? true : resolvedFilter === "unresolved" ? false : undefined;

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setRequestIdFilter(requestIdInput.trim());
      setPage(0);
    }, 300);

    return () => window.clearTimeout(handle);
  }, [requestIdInput]);

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "audit-logs",
      page,
      severityFilter,
      resolvedFilter,
      createdFromIso,
      createdToIso,
      normalizedActionFilter,
      requestIdFilter,
    ],
    queryFn: () =>
      auditLogsApi.list({
        limit,
        offset: page * limit,
        action: normalizedActionFilter.length > 0 ? normalizedActionFilter : undefined,
        severity: severityFilter === "all" ? undefined : severityFilter,
        resolved: resolvedValue,
        createdFrom: createdFromIso,
        createdTo: createdToIso,
        requestId: requestIdFilter.trim() || undefined,
      }),
    enabled: isAuthenticated,
  });

  const { data: actionMappingsData } = useQuery({
    queryKey: ["action-mappings"],
    queryFn: () => actionMappingsApi.list(),
    enabled: isAuthenticated,
  });

  const actionUiNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const mapping of actionMappingsData?.mappings ?? []) {
      if (mapping.uiName) {
        map[mapping.action] = mapping.uiName;
      }
    }
    return map;
  }, [actionMappingsData]);

  const getActionLabel = useCallback(
    (action: string) => {
      const labelKey = actionLabelMap[action];
      return actionUiNameMap[action] ?? (labelKey ? t(labelKey) : formatAction(action));
    },
    [actionUiNameMap, t],
  );

  const actionOptions = useMemo(() => {
    const actionSet = new Set<string>();
    for (const mapping of actionMappingsData?.mappings ?? []) {
      actionSet.add(mapping.action);
    }
    for (const action of Object.keys(actionLabelMap)) {
      actionSet.add(action);
    }
    for (const log of data?.logs ?? []) {
      actionSet.add(log.action);
    }
    const actions = Array.from(actionSet);
    actions.sort((left, right) => {
      const leftLabel = getActionLabel(left);
      const rightLabel = getActionLabel(right);
      return leftLabel.localeCompare(rightLabel);
    });
    return actions.map((action) => ({
      value: action,
      label: getActionLabel(action),
    }));
  }, [actionMappingsData, data?.logs, getActionLabel]);

  const queryClient = useQueryClient();

  const updateLogMutation = useMutation({
    mutationFn: ({
      logId,
      updates,
    }: {
      logId: string;
      updates: { severity?: AuditLogSeverity; resolved?: boolean };
    }) => auditLogsApi.update(logId, updates),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  const bulkUpdateResolvedMutation = useMutation({
    mutationFn: async ({ logIds, resolved }: { logIds: string[]; resolved: boolean }) => {
      if (logIds.length === 0) {
        return 0;
      }
      return auditLogsApi.bulkUpdateResolved(logIds, resolved);
    },
    onSuccess: () => {
      setSelectedLogIds(new Set());
      void queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  const handleUpdateSeverity = (logId: string, severity: AuditLogSeverity) => {
    updateLogMutation.mutate({ logId, updates: { severity } });
  };

  const handleToggleResolved = (log: AuditLogEntry) => {
    updateLogMutation.mutate({ logId: log.id, updates: { resolved: !log.resolvedAt } });
  };

  const handleCloseModal = () => {
    setSelectedLog(null);
  };

  const handleToggleAction = (action: string) => {
    setActionFilter((current) =>
      current.includes(action) ? current.filter((item) => item !== action) : [...current, action],
    );
    setPage(0);
  };

  useEffect(() => {
    setSelectedLogIds(new Set());
  }, [
    page,
    severityFilter,
    resolvedFilter,
    createdFromIso,
    createdToIso,
    normalizedActionFilter,
    requestIdFilter,
  ]);

  const currentLogIds = useMemo(() => data?.logs?.map((log) => log.id) ?? [], [data?.logs]);
  const allSelected =
    currentLogIds.length > 0 && currentLogIds.every((logId) => selectedLogIds.has(logId));
  const selectedLogs = useMemo(
    () => data?.logs?.filter((log) => selectedLogIds.has(log.id)) ?? [],
    [data?.logs, selectedLogIds],
  );
  const resolvableLogIds = selectedLogs.filter((log) => !log.resolvedAt).map((log) => log.id);
  const reopenableLogIds = selectedLogs.filter((log) => log.resolvedAt).map((log) => log.id);

  const handleToggleSelectLog = (logId: string) => {
    setSelectedLogIds((current) => {
      const next = new Set(current);
      if (next.has(logId)) {
        next.delete(logId);
      } else {
        next.add(logId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    setSelectedLogIds((_current) => {
      if (allSelected) {
        return new Set();
      }
      return new Set(currentLogIds);
    });
  };

  const handleResolveSelected = () => {
    bulkUpdateResolvedMutation.mutate({ logIds: resolvableLogIds, resolved: true });
  };

  const handleReopenSelected = () => {
    bulkUpdateResolvedMutation.mutate({ logIds: reopenableLogIds, resolved: false });
  };

  return (
    <div>
      <h1 className="admin-page-title">{t("nav.audit")}</h1>

      <div style={{ marginBottom: "var(--space-lg)", maxWidth: "var(--admin-field-width-lg)" }}>
        <label className="admin-field">
          {t("audit.search")}
          <InputControl
            type="search"
            value={requestIdInput}
            onChange={(e) => {
              setRequestIdInput(e.target.value);
            }}
            placeholder={t("audit.requestId")}
          />
        </label>
      </div>

      <div
        style={{
          marginBottom: "var(--space-xl)",
          display: "flex",
          gap: "var(--space-lg)",
          flexWrap: "wrap",
        }}
      >
        <label className="admin-field">
          {t("audit.severity")}
          <SelectControl
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value as AuditLogSeverity | "all");
              setPage(0);
            }}
          >
            <option value="all">{t("audit.all")}</option>
            {severityOptions.map((severity) => (
              <option key={severity} value={severity}>
                {severityLabel(severity)}
              </option>
            ))}
          </SelectControl>
        </label>

        <label className="admin-field">
          {t("audit.resolved")}
          <SelectControl
            value={resolvedFilter}
            onChange={(e) => {
              setResolvedFilter(e.target.value as "all" | "resolved" | "unresolved");
              setPage(0);
            }}
          >
            <option value="all">{t("audit.all")}</option>
            <option value="resolved">{t("audit.resolved")}</option>
            <option value="unresolved">{t("audit.unresolved")}</option>
          </SelectControl>
        </label>

        <div
          style={{
            color: colors.text,
            display: "flex",
            flexDirection: "column",
            gap: "calc(var(--space-xs) / 2)",
            minWidth: "var(--admin-field-width-sm)",
          }}
        >
          <span>{t("audit.action")}</span>
          <details style={{ position: "relative" }}>
            <summary
              style={{
                cursor: "pointer",
                padding: "var(--space-xs)",
                borderRadius: "var(--radius-sm)",
                border: `var(--control-border-width) solid ${colors.border}`,
                background: colors.surface,
                color: colors.text,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-xs)",
              }}
            >
              {actionFilter.length > 0
                ? t("audit.selected", { count: actionFilter.length })
                : t("audit.all")}
            </summary>
            <div
              style={{
                position: "absolute",
                top: "calc(100% + calc(var(--space-xs) / 2))",
                left: 0,
                zIndex: 10,
                minWidth: "var(--admin-field-width-md)",
                background: colors.surface,
                border: `var(--control-border-width) solid ${colors.border}`,
                borderRadius: "var(--radius-sm)",
                padding: "var(--space-sm)",
                boxShadow: "var(--shadow-popover)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "var(--space-xs)",
                }}
              >
                <span style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                  {t("audit.selectActions")}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setActionFilter([]);
                    setPage(0);
                  }}
                  style={{ color: colors.textMuted, padding: 0, boxShadow: "none" }}
                >
                  {t("audit.clear")}
                </Button>
              </div>
              {actionOptions.length === 0 ? (
                <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                  {t("audit.noActions")}
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-xs)",
                    maxHeight: "var(--admin-scroll-height-md)",
                    overflowY: "auto",
                  }}
                >
                  {actionOptions.map((option) => (
                    <label
                      key={option.value}
                      className="flex flex--align-center flex--gap-xs text-primary"
                    >
                      <input
                        type="checkbox"
                        checked={actionFilter.includes(option.value)}
                        onChange={() => handleToggleAction(option.value)}
                      />
                      <span style={{ fontSize: "var(--type-supporting-size)" }}>
                        {option.label}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </details>
        </div>

        <label className="admin-field">
          {t("audit.from")}
          <InputControl
            type="datetime-local"
            value={createdFrom}
            onChange={(e) => {
              setCreatedFrom(e.target.value);
              setPage(0);
            }}
          />
        </label>

        <label className="admin-field">
          {t("audit.to")}
          <InputControl
            type="datetime-local"
            value={createdTo}
            onChange={(e) => {
              setCreatedTo(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>

      {isLoading ? (
        <div style={{ color: colors.text }}>{t("common.loading")}</div>
      ) : error ? (
        <div style={{ color: colors.text, padding: "var(--space-xl)" }}>{t("audit.error")}</div>
      ) : !data || !data.logs || data.logs.length === 0 ? (
        <div className="admin-empty">{t("audit.noLogs")}</div>
      ) : (
        <>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: "var(--space-sm)",
              gap: "var(--space-md)",
              flexWrap: "wrap",
            }}
          >
            <span style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
              {selectedLogIds.size > 0
                ? t("audit.selected", { count: selectedLogIds.size })
                : t("audit.selectBulk")}
            </span>
            <div style={{ display: "flex", gap: "var(--space-sm)", flexWrap: "wrap" }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleResolveSelected}
                disabled={resolvableLogIds.length === 0 || bulkUpdateResolvedMutation.isPending}
              >
                {t("audit.resolveSelected")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReopenSelected}
                disabled={reopenableLogIds.length === 0 || bulkUpdateResolvedMutation.isPending}
                style={{ background: colors.surfaceMuted, color: colors.text }}
              >
                {t("audit.reopenSelected")}
              </Button>
            </div>
          </div>
          <div className="admin-table-frame">
            <table
              className="data-table data-table--padded data-table--lined data-table--headed"
              style={{ minWidth: "var(--admin-table-width-md)" }}
            >
              <thead>
                <tr>
                  <th style={{ textAlign: "center", width: "var(--control-height-lg)" }}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={handleToggleSelectAll}
                      disabled={currentLogIds.length === 0}
                      aria-label={t("audit.selectAll")}
                    />
                  </th>
                  <th>{t("audit.created")}</th>
                  <th>{t("audit.action")}</th>
                  <th>{t("audit.entity")}</th>
                  <th>{t("audit.actor")}</th>
                  <th>{t("audit.severity")}</th>
                  <th>{t("audit.outcome")}</th>
                  <th>{t("audit.summary")}</th>
                  <th>{t("audit.resolved")}</th>
                  <th>{t("audit.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={selectedLogIds.has(log.id)}
                        onChange={() => handleToggleSelectLog(log.id)}
                        disabled={bulkUpdateResolvedMutation.isPending}
                        aria-label={t("audit.selectLog", { id: log.id })}
                      />
                    </td>
                    <td>{new Date(log.createdAt).toLocaleString()}</td>
                    <td>{getActionLabel(log.action)}</td>
                    <td>{formatLabel(log.entityType, entityLabelMap)}</td>
                    <td>{log.actorDisplayName || log.actorUsername || log.actorUserId || "-"}</td>
                    <td>
                      <SelectControl
                        controlSize="sm"
                        value={log.severity}
                        onChange={(e) =>
                          handleUpdateSeverity(log.id, e.target.value as AuditLogSeverity)
                        }
                        disabled={
                          updateLogMutation.isPending || bulkUpdateResolvedMutation.isPending
                        }
                        style={{
                          color: severityColors[log.severity],
                          fontWeight: "var(--font-weight-semibold)",
                          textTransform: "uppercase",
                          fontSize: "var(--type-supporting-size)",
                        }}
                      >
                        {severityOptions.map((severity) => (
                          <option key={severity} value={severity}>
                            {severityLabel(severity)}
                          </option>
                        ))}
                      </SelectControl>
                    </td>
                    <td>{formatAction(log.outcome)}</td>
                    <td className="text-secondary">{buildSummary(log, getActionLabel)}</td>
                    <td>
                      {log.resolvedAt ? (
                        <span style={{ color: colors.success }}>{t("audit.resolved")}</span>
                      ) : (
                        <span style={{ color: colors.warning }}>{t("audit.open")}</span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex--wrap flex--gap-xs">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                          style={{
                            background: colors.border,
                            color: colors.text,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("audit.view")}
                        </Button>
                        <Button
                          type="button"
                          variant={log.resolvedAt ? "primary" : "secondary"}
                          size="sm"
                          onClick={() => handleToggleResolved(log)}
                          disabled={
                            updateLogMutation.isPending || bulkUpdateResolvedMutation.isPending
                          }
                          style={{ color: colors.text, whiteSpace: "nowrap" }}
                        >
                          {log.resolvedAt ? t("audit.reopen") : t("audit.markResolved")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.logs.length >= limit && (
            <div className="admin-pagination">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                {t("audit.previous")}
              </Button>
              <span style={{ color: colors.text }}>{t("audit.page", { number: page + 1 })}</span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPage((p) => p + 1)}
                disabled={data.logs.length < limit}
              >
                {t("audit.next")}
              </Button>
            </div>
          )}
        </>
      )}

      {selectedLog && (
        <div className="admin-dialog-backdrop" onClick={handleCloseModal}>
          <div className="admin-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="admin-dialog-header">
              <h2 className="text-xl">{t("audit.details")}</h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t("audit.closeDetails")}
                onClick={handleCloseModal}
                style={{
                  color: colors.text,
                  fontSize: "var(--type-section-title-size)",
                  padding: "calc(var(--space-xs) / 2) var(--space-xs)",
                }}
              >
                ×
              </Button>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.created")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {new Date(selectedLog.createdAt).toLocaleString()}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.action")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {getActionLabel(selectedLog.action)}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.entity")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {formatLabel(selectedLog.entityType, entityLabelMap)}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.actor")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {selectedLog.actorUsername || selectedLog.actorUserId || "-"}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.severity")}
              </div>
              <div
                style={{
                  color: severityColors[selectedLog.severity],
                  fontSize: "var(--type-body-size)",
                  fontWeight: "var(--font-weight-semibold)",
                }}
              >
                {severityLabel(selectedLog.severity)}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.outcome")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {formatAction(selectedLog.outcome)}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-md)" }}>
              <div style={{ color: colors.textMuted, fontSize: "var(--type-supporting-size)" }}>
                {t("audit.resolved")}
              </div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {selectedLog.resolvedAt
                  ? new Date(selectedLog.resolvedAt).toLocaleString()
                  : t("audit.open")}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-lg)" }}>
              <div className="admin-detail-label">{t("audit.summary")}</div>
              <div style={{ color: colors.text, fontSize: "var(--type-body-size)" }}>
                {buildSummary(selectedLog, getActionLabel)}
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-lg)" }}>
              <div className="admin-detail-label">{t("audit.metadata")}</div>
              {selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 ? (
                <div
                  style={{
                    background: colors.surfaceMuted,
                    padding: "var(--space-md)",
                    borderRadius: "var(--radius-sm)",
                    border: `var(--control-border-width) solid ${colors.border}`,
                    maxHeight: "var(--admin-scroll-height-md)",
                    overflow: "auto",
                  }}
                >
                  {getChangeList(selectedLog.metadata).length > 0 && (
                    <div style={{ marginBottom: "var(--space-md)" }}>
                      <div style={{ color: colors.textMuted, marginBottom: "var(--space-xs)" }}>
                        {t("audit.changes")}
                      </div>
                      <table className="data-table data-table--padded data-table--dense data-table--lined">
                        <thead>
                          <tr>
                            <th>{t("audit.field")}</th>
                            <th>{t("audit.from")}</th>
                            <th>{t("audit.to")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getChangeList(selectedLog.metadata).map((change) => (
                            <tr key={change.field}>
                              <td className="font-weight-600">
                                {formatLabel(change.field, fieldLabelMap)}
                              </td>
                              <td>{formatMetadataValue(change.oldValue)}</td>
                              <td>{formatMetadataValue(change.nextValue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {Object.entries(selectedLog.metadata).filter(([key]) => key !== "changes")
                    .length > 0 && (
                    <div>
                      <div style={{ color: colors.textMuted, marginBottom: "var(--space-xs)" }}>
                        {t("audit.context")}
                      </div>
                      <table className="data-table data-table--padded data-table--dense data-table--lined">
                        <tbody>
                          {Object.entries(selectedLog.metadata)
                            .filter(([key]) => key !== "changes")
                            .map(([key, value]) => (
                              <tr key={key}>
                                <td className="font-weight-600" style={{ width: "35%" }}>
                                  {formatLabel(key, metadataLabelMap)}
                                </td>
                                <td>{formatMetadataValue(value)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: colors.textMuted }}>{t("audit.noMetadata")}</div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                type="button"
                variant="ghost"
                onClick={handleCloseModal}
                style={{
                  color: colors.text,
                  border: `var(--control-border-width) solid ${colors.border}`,
                }}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AuditLogsPage;
