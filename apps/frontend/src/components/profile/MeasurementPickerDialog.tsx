import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { InputControl, Switch } from "@fitvibe/ui";
import { FormFeedback, FormStack } from "../composites/FormStack";
import { Modal } from "../composites/Modal";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { measurementUnit, type AthleteUnits } from "../../lib/measurements/format";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import {
  listMeasurementAttributes,
  updateMeasurementVisibility,
  type MeasurementCategory,
} from "../../services/api";

interface MeasurementPickerDialogProps {
  category: MeasurementCategory;
  units: AthleteUnits;
  onClose: () => void;
}

/**
 * Searches the whole catalogue and chooses which measurements are shown
 * (US-21.3). Hiding one keeps its recorded values.
 */
export const MeasurementPickerDialog: React.FC<MeasurementPickerDialogProps> = ({
  category,
  units,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const catalogue = useQuery({
    queryKey: [...MEASUREMENTS_QUERY_KEY, "catalogue", category, i18n.language],
    queryFn: () =>
      listMeasurementAttributes(category, { lang: i18n.language, includeHidden: true }),
  });
  const choose = useMutation({
    mutationFn: ({ id, isVisible }: { id: string; isVisible: boolean }) =>
      updateMeasurementVisibility(category, id, isVisible),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MEASUREMENTS_QUERY_KEY }),
  });

  const needle = search.trim().toLocaleLowerCase(i18n.language);
  const matches = (catalogue.data ?? []).filter((attribute) =>
    attribute.label.toLocaleLowerCase(i18n.language).includes(needle),
  );

  return (
    <Modal
      open
      width="md"
      title={t("measurements.choose")}
      description={t("measurements.chooseHelp")}
      onClose={onClose}
    >
      <FormStack as="div">
        <label className="form-label">
          <span className="form-label-text">{t("measurements.search")}</span>
          <InputControl
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {choose.isError ? (
          <FormFeedback tone="danger">{t("measurements.chooseError")}</FormFeedback>
        ) : null}
        {catalogue.isError ? (
          <RetryErrorPanel
            message={t("measurements.loadError")}
            retryLabel={t("actions.retry")}
            onRetry={() => void catalogue.refetch()}
            isRetrying={catalogue.isFetching}
          />
        ) : catalogue.isLoading ? (
          <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
        ) : matches.length === 0 ? (
          <div className="training-empty">{t("measurements.noMatch")}</div>
        ) : (
          <ul className="stack-list">
            {matches.map((attribute) => {
              const unit = measurementUnit({ ...attribute, category }, units);
              return (
                <li key={attribute.id}>
                  <Switch
                    label={unit ? `${attribute.label} (${unit})` : attribute.label}
                    checked={attribute.isVisible}
                    disabled={choose.isPending}
                    onChange={(event) =>
                      choose.mutate({ id: attribute.id, isVisible: event.target.checked })
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </FormStack>
    </Modal>
  );
};
