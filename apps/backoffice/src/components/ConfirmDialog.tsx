import { useId } from "react";
import { useUiText } from "../i18n/ui";
import { ModalDialog } from "./ModalDialog";
import { Button } from "./ui/Button";

type Props = {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Asks before something that is easy to press by mistake. */
export function ConfirmDialog({ title, description, confirmLabel, onConfirm, onCancel }: Props) {
  const t = useUiText();
  const id = useId();
  return (
    <ModalDialog titleId={`${id}-title`} descriptionId={`${id}-text`} onCancel={onCancel}>
      <div className="grid grid--gap-md">
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-text`}>{description}</p>
        <div className="flex flex--wrap flex--gap-sm">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="button" variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
