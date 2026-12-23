import type React from "react";
import { useState } from "react";
import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { InputControl, SelectControl } from "@fitvibe/ui";
import { useBackofficeLocale, useUiText } from "../i18n/ui";
import {
  MEASUREMENT_UNIT_TYPES,
  measurementsApi,
  type CreateMeasurementRequest,
  type MeasurementCategory,
  type MeasurementDefinition,
  type MeasurementUnitType,
} from "../services/api";
import { Button } from "../components/ui/Button";

const DUPLICATE_STATUS = 409;

/** The server enforces the same lengths. */
const MEASUREMENT_TEXT_LIMITS = { label: 120, description: 240, granularity: 32 } as const;

const CELL_STYLE = { padding: "var(--space-sm)", textAlign: "start" } as const;

const EMPTY_FORM = {
  label: "",
  description: "",
  unitType: "length" as MeasurementUnitType,
  granularity: "",
  system: "metric" as "metric" | "imperial",
  min: "",
  max: "",
  sourceA: "",
  sourceB: "",
};

const optionalNumber = (value: string) => (value.trim() === "" ? undefined : Number(value));

/** The global measurement catalogue: list and add definitions (US-21.1, US-21.4). */
const MeasurementsPage: React.FC = () => {
  const t = useUiText();
  const locale = useBackofficeLocale();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<MeasurementCategory>("bio");
  const [derived, setDerived] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (patch: Partial<typeof EMPTY_FORM>) =>
    setForm((current) => ({ ...current, ...patch }));

  const catalogue = useQuery({
    queryKey: ["measurements", category, locale],
    queryFn: () => measurementsApi.list(category, locale),
  });
  const definitions = catalogue.data ?? [];
  const recorded = definitions.filter((definition) => !definition.derivedOperator);
  const nameOf = (id: string | null) => definitions.find((item) => item.id === id)?.label ?? "";

  const create = useMutation({
    mutationFn: (payload: CreateMeasurementRequest) => measurementsApi.create(category, payload),
    onSuccess: async () => {
      setForm(EMPTY_FORM);
      await queryClient.invalidateQueries({ queryKey: ["measurements"] });
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    create.mutate({
      label: form.label.trim(),
      description: form.description.trim() || undefined,
      ...(derived
        ? {
            unitType: "ratio",
            granularity: "ratio",
            measurementSystem: "metric",
            derivedOperator: "ratio",
            derivedFromAId: form.sourceA,
            derivedFromBId: form.sourceB,
          }
        : {
            unitType: form.unitType,
            granularity: form.granularity.trim(),
            measurementSystem: form.system,
            minValue: optionalNumber(form.min),
            maxValue: optionalNumber(form.max),
          }),
    });
  };

  const rangeOf = (definition: MeasurementDefinition) => {
    if (definition.derivedOperator) {
      return `${nameOf(definition.derivedFromAId)} ÷ ${nameOf(definition.derivedFromBId)}`;
    }
    const [min, max] =
      definition.measurementSystem === "metric"
        ? [definition.minValueMetric, definition.maxValueMetric]
        : [definition.minValueImperial, definition.maxValueImperial];
    return min === null && max === null ? "–" : `${min ?? "–"} … ${max ?? "–"}`;
  };

  const field = (label: string, control: React.ReactNode) => (
    <label className="form-label">
      <span className="form-label-text">{label}</span>
      {control}
    </label>
  );
  const sourceSelect = (value: string, onChange: (id: string) => void) => (
    <SelectControl required value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t("measurements.pick")}</option>
      {recorded.map((definition) => (
        <option key={definition.id} value={definition.id}>
          {definition.label}
        </option>
      ))}
    </SelectControl>
  );

  return (
    <div className="grid grid--gap-md">
      <h1>{t("measurements.title")}</h1>
      {field(
        t("measurements.category"),
        <SelectControl
          value={category}
          onChange={(event) => {
            setCategory(event.target.value as MeasurementCategory);
            set({ sourceA: "", sourceB: "" });
          }}
        >
          <option value="bio">{t("measurements.bio")}</option>
          <option value="perf">{t("measurements.perf")}</option>
        </SelectControl>,
      )}

      {catalogue.isLoading ? <p>{t("common.loading")}</p> : null}
      {catalogue.isError ? <p role="alert">{t("measurements.loadError")}</p> : null}
      {catalogue.data ? (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th scope="col" style={CELL_STYLE}>
                  {t("measurements.label")}
                </th>
                <th scope="col" style={CELL_STYLE}>
                  {t("measurements.granularity")}
                </th>
                <th scope="col" style={CELL_STYLE}>
                  {t("measurements.rangeOrRule")}
                </th>
              </tr>
            </thead>
            <tbody>
              {definitions.map((definition) => (
                <tr key={definition.id}>
                  <th scope="row" style={CELL_STYLE}>
                    {definition.label}
                  </th>
                  <td style={CELL_STYLE}>{definition.granularity}</td>
                  <td style={CELL_STYLE}>{rangeOf(definition)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* The form waits for the list above it, so it never jumps down. */}
      {catalogue.isLoading ? null : (
        <form className="grid grid--gap-sm" onSubmit={submit}>
          <h2>{t("measurements.add")}</h2>
          <p>{t("measurements.addHelp")}</p>
          {field(
            t("measurements.label"),
            <InputControl
              required
              maxLength={MEASUREMENT_TEXT_LIMITS.label}
              value={form.label}
              onChange={(event) => set({ label: event.target.value })}
            />,
          )}
          {field(
            t("measurements.description"),
            <InputControl
              maxLength={MEASUREMENT_TEXT_LIMITS.description}
              value={form.description}
              onChange={(event) => set({ description: event.target.value })}
            />,
          )}
          {field(
            t("measurements.source"),
            <SelectControl
              value={derived ? "derived" : "recorded"}
              onChange={(event) => setDerived(event.target.value === "derived")}
            >
              <option value="recorded">{t("measurements.recorded")}</option>
              <option value="derived">{t("measurements.derived")}</option>
            </SelectControl>,
          )}
          {derived ? (
            <>
              {field(
                t("measurements.sourceA"),
                sourceSelect(form.sourceA, (sourceA) => set({ sourceA })),
              )}
              {field(
                t("measurements.sourceB"),
                sourceSelect(form.sourceB, (sourceB) => set({ sourceB })),
              )}
            </>
          ) : (
            <>
              {field(
                t("measurements.unitType"),
                <SelectControl
                  value={form.unitType}
                  onChange={(event) => set({ unitType: event.target.value as MeasurementUnitType })}
                >
                  {MEASUREMENT_UNIT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`measurements.types.${type}`)}
                    </option>
                  ))}
                </SelectControl>,
              )}
              {field(
                t("measurements.granularity"),
                <InputControl
                  required
                  maxLength={MEASUREMENT_TEXT_LIMITS.granularity}
                  value={form.granularity}
                  onChange={(event) => set({ granularity: event.target.value })}
                />,
              )}
              {field(
                t("measurements.system"),
                <SelectControl
                  value={form.system}
                  onChange={(event) => set({ system: event.target.value as "metric" | "imperial" })}
                >
                  <option value="metric">{t("measurements.metric")}</option>
                  <option value="imperial">{t("measurements.imperial")}</option>
                </SelectControl>,
              )}
              {field(
                t("measurements.min"),
                <InputControl
                  type="number"
                  step="any"
                  value={form.min}
                  onChange={(event) => set({ min: event.target.value })}
                />,
              )}
              {field(
                t("measurements.max"),
                <InputControl
                  type="number"
                  step="any"
                  value={form.max}
                  onChange={(event) => set({ max: event.target.value })}
                />,
              )}
            </>
          )}
          {create.isError ? (
            <p role="alert">
              {isAxiosError(create.error) && create.error.response?.status === DUPLICATE_STATUS
                ? t("measurements.duplicate")
                : t("measurements.saveError")}
            </p>
          ) : null}
          {create.isSuccess ? <p role="status">{t("measurements.saved")}</p> : null}
          <Button type="submit" disabled={create.isPending}>
            {t("measurements.add")}
          </Button>
        </form>
      )}
    </div>
  );
};

export default MeasurementsPage;
