import type React from "react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { InputControl, TextareaControl } from "@fitvibe/ui";
import { FreshTotpDialog } from "../../components/FreshTotpDialog";
import { Button } from "../../components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../components/ui/Card";
import { useBackofficeLocale, useUiText } from "../../i18n/ui";
import {
  apiErrorCode,
  legalApi,
  type LegalParameter,
  type LegalParameterChange,
} from "../../services/api";

const GROUPS = ["age", "retention", "operator"] as const;
const REASON_ROWS = 3;
/** The server takes no longer reason (`ChangeParametersSchema`). */
const REASON_MAX_LENGTH = 1000;
/** Refusals that need another value, not another code. */
const VALUE_ERRORS = new Set([
  "PARAMETER_CONFLICT",
  "PARAMETER_UNCHANGED",
  "PARAMETER_START_IN_PAST",
]);

const isNumber = (parameter: LegalParameter) =>
  parameter.kind !== "email" && parameter.kind !== "text";

const LegalValues: React.FC = () => {
  const t = useUiText();
  const locale = useBackofficeLocale();
  const queryClient = useQueryClient();
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [effectiveAt, setEffectiveAt] = useState("");
  const [confirming, setConfirming] = useState<{ cancel?: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { data, isError } = useQuery({
    queryKey: ["legal", "parameters"],
    queryFn: legalApi.parameters,
  });

  if (!data) {
    return (
      <p role={isError ? "alert" : "status"}>
        {t(isError ? "legal.loadFailed" : "common.loading")}
      </p>
    );
  }

  const label = (key: string) => t(`legal.parameter.${key}`);
  const shown = (key: string, value: string | number) => {
    const parameter = data.parameters.find((candidate) => candidate.key === key);
    return parameter && isNumber(parameter)
      ? t(`legal.unit.${parameter.kind}`, { value })
      : String(value);
  };
  const dateTime = (value: string) => new Date(value).toLocaleString(locale);
  const changes = Object.fromEntries(
    data.parameters
      .filter(({ key, value }) => edited[key] !== undefined && edited[key] !== String(value))
      .map((parameter) => [
        parameter.key,
        isNumber(parameter) ? Number(edited[parameter.key]) : edited[parameter.key],
      ]),
  );
  const changedKeys = Object.keys(changes);

  const confirm = async (totpCode: string) => {
    try {
      if (confirming?.cancel) {
        await legalApi.cancelChange(confirming.cancel, totpCode);
        setMessage(t("legal.changeCanceled"));
      } else {
        await legalApi.changeParameters({
          changes,
          reason: reason.trim(),
          effectiveAt: effectiveAt ? new Date(effectiveAt).toISOString() : undefined,
          totpCode,
        });
        setEdited({});
        setReason("");
        setEffectiveAt("");
        setMessage(t("legal.changeSaved"));
      }
    } catch (error) {
      const code = apiErrorCode(error);
      if (!code || !VALUE_ERRORS.has(code)) {
        throw error;
      }
      setMessage(t(`legal.error.${code}`));
    }
    setConfirming(null);
    await queryClient.invalidateQueries({ queryKey: ["legal"] });
  };

  return (
    <form
      className="grid grid--gap-lg"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(null);
        setConfirming({});
      }}
    >
      {GROUPS.map((group) => (
        <Card key={group}>
          <CardHeader>
            <CardTitle>{t(`legal.group.${group}`)}</CardTitle>
            <CardDescription>{t(`legal.group.${group}Description`)}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid--gap-md">
            {data.parameters
              .filter((parameter) => parameter.group === group)
              .map((parameter) => (
                <label key={parameter.key} className="grid grid--gap-xs">
                  <span>{label(parameter.key)}</span>
                  <InputControl
                    type={isNumber(parameter) ? "number" : parameter.kind}
                    min={parameter.min}
                    max={parameter.max}
                    maxLength={parameter.maxLength}
                    required
                    value={edited[parameter.key] ?? String(parameter.value)}
                    onChange={(event) => {
                      const { value } = event.target;
                      setEdited((current) => ({ ...current, [parameter.key]: value }));
                    }}
                  />
                  <span className="text-secondary text-08">
                    {t(`legal.parameter.${parameter.key}Help`)}{" "}
                    {parameter.min !== undefined && parameter.max !== undefined
                      ? t("legal.limits", {
                          min: parameter.min,
                          max: shown(parameter.key, parameter.max),
                        })
                      : null}
                  </span>
                </label>
              ))}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle>{t("legal.saveChange")}</CardTitle>
          <CardDescription>
            {changedKeys.length > 0
              ? t("legal.changedValues", { values: changedKeys.map(label).join(", ") })
              : t("legal.nothingChanged")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid--gap-md">
          <label className="grid grid--gap-xs">
            <span>{t("legal.reason")}</span>
            <TextareaControl
              rows={REASON_ROWS}
              required
              maxLength={REASON_MAX_LENGTH}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label className="grid grid--gap-xs">
            <span>{t("legal.effectiveFrom")}</span>
            <InputControl
              type="datetime-local"
              value={effectiveAt}
              onChange={(event) => setEffectiveAt(event.target.value)}
            />
            <span className="text-secondary text-08">{t("legal.startHelp")}</span>
          </label>
          <Button type="submit" disabled={changedKeys.length === 0 || !reason.trim()}>
            {t("legal.saveChange")}
          </Button>
          {message ? <p role="status">{message}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("legal.changeHistory")}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.changes.length === 0 ? (
            <p className="text-secondary">{t("legal.noChanges")}</p>
          ) : (
            <div className="data-table-scroll">
              <table className="data-table data-table--padded data-table--compact data-table--lined">
                <thead>
                  <tr>
                    <th align="left">{t("legal.value")}</th>
                    <th align="left">{t("legal.newValue")}</th>
                    <th align="left">{t("legal.effectiveFrom")}</th>
                    <th align="left">{t("legal.changedBy")}</th>
                    <th align="left">{t("legal.reason")}</th>
                    <th align="left">{t("legal.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.changes.map((change: LegalParameterChange) => (
                    <tr key={change.changeId + change.key}>
                      <td>{label(change.key)}</td>
                      <td>{shown(change.key, change.value)}</td>
                      <td>{dateTime(change.effectiveAt)}</td>
                      <td>{change.createdBy ?? t("legal.unknownPerson")}</td>
                      <td>{change.reason}</td>
                      <td>
                        {t(`legal.status.${change.status}`)}{" "}
                        {change.status === "scheduled" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirming({ cancel: change.changeId })}
                          >
                            {t("legal.cancelChange")}
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {confirming ? (
        <FreshTotpDialog
          actionLabel={t(confirming.cancel ? "legal.cancelChange" : "legal.saveChange")}
          onConfirm={confirm}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </form>
  );
};

export default LegalValues;
