import type React from "react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, InputControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { Modal } from "../composites/Modal";
import {
  localDateKey,
  localDateTimeToIso,
  localTimeKey,
} from "../../lib/scheduling/sessionSchedule";
import { apiErrorCode } from "../../services/httpApi";
import { deleteFast, startFast, updateFast, type Fast } from "../../services/trackingApi";

/** What the server found wrong with the times; each has its own text. */
const TIME_ERRORS: readonly string[] = [
  "FAST_IN_FUTURE",
  "FAST_ENDS_BEFORE_START",
  "FAST_OVERLAPS",
  "FAST_ALREADY_RUNNING",
];

const toInput = (instant: string | Date) => `${localDateKey(instant)}T${localTimeKey(instant)}`;
const fromInput = (value: string) => {
  const [day, time] = value.split("T");
  return localDateTimeToIso(day, time ?? "");
};

interface FastTimesDialogProps {
  /** The fast to correct, or null to start one at an earlier time. */
  fast: Fast | null;
  onClose: () => void;
  onChanged: () => void;
}

/** Starts a fast at an earlier time, or corrects or deletes one (US-25.3-AC01). */
export const FastTimesDialog: React.FC<FastTimesDialogProps> = ({ fast, onClose, onChanged }) => {
  const { t } = useTranslation();
  const initial = {
    start: toInput(fast?.startedAt ?? new Date()),
    end: fast?.endedAt ? toInput(fast.endedAt) : null,
  };
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);

  const change = useMutation({
    mutationFn: async (action: "save" | "delete") => {
      if (action === "delete") {
        await deleteFast(fast!.id);
        return;
      }
      // Only a changed time is sent: the field shows minutes, the server keeps seconds.
      const startedAt = !fast || start !== initial.start ? fromInput(start) : undefined;
      const endedAt = end !== null && end !== initial.end ? fromInput(end) : undefined;
      if (startedAt === null || endedAt === null) {
        throw new Error("INVALID_TIME");
      }
      if (!fast) {
        await startFast(startedAt);
      } else if (startedAt || endedAt) {
        await updateFast(fast.id, { startedAt, endedAt });
      }
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });
  const code = apiErrorCode(change.error);

  const timeField = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="form-label">
      <span className="form-label-text">{label}</span>
      <InputControl
        type="datetime-local"
        required
        max={toInput(new Date())}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );

  return (
    <Modal
      open
      width="sm"
      title={t(fast ? "fasting.correct" : "fasting.startEarlier")}
      onClose={onClose}
    >
      <FormStack
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate("save");
        }}
      >
        {timeField(t("fasting.started"), start, setStart)}
        {end !== null ? timeField(t("fasting.ended"), end, setEnd) : null}
        {change.isError ? (
          <FormFeedback tone="danger">
            {t(`fasting.errors.${code && TIME_ERRORS.includes(code) ? code : "save"}`)}
          </FormFeedback>
        ) : null}
        <FormActions>
          <Button type="submit" disabled={change.isPending}>
            {t(fast ? "common.save" : "fasting.start")}
          </Button>
          {fast ? (
            <Button
              type="button"
              variant="danger"
              disabled={change.isPending}
              onClick={() => change.mutate("delete")}
            >
              {t("fasting.delete")}
            </Button>
          ) : null}
        </FormActions>
      </FormStack>
    </Modal>
  );
};
