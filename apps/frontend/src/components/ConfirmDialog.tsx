import type React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@fitvibe/ui";
import { Modal } from "./composites/Modal";
import { FormFeedback } from "./composites/FormStack";
import { useTranslation } from "react-i18next";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "info";
  /**
   * While the confirmed action runs: the confirm button shows progress, and the
   * dialog can't be cancelled or confirmed again (ADR-055).
   */
  isConfirming?: boolean;
  /** Why the confirmed action failed, shown under the message; the dialog stays open. */
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = "warning",
  isConfirming = false,
  error,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  return (
    <Modal
      open={isOpen}
      title={title}
      onClose={isConfirming ? undefined : onCancel}
      width="sm"
      footer={
        <>
          <Button variant="secondary" disabled={isConfirming} onClick={onCancel}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            isLoading={isConfirming}
            disabled={isConfirming}
            onClick={onConfirm}
          >
            {confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      <div data-component="confirm-dialog" data-tone={variant}>
        <span aria-hidden="true" data-slot="confirm-dialog-icon">
          <AlertTriangle />
        </span>
        <p data-slot="confirm-dialog-message">{message}</p>
      </div>
      {error ? <FormFeedback tone="danger">{error}</FormFeedback> : null}
    </Modal>
  );
};
