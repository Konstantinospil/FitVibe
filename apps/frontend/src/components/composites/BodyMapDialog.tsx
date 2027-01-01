import { Button } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { BODY_AREAS, bodyAreaNameKey, type BodyArea } from "../../constants/bodyAreas";
import { BodyMap } from "../domain/BodyMap";
import { FormActions, FormStack } from "./FormStack";
import { Modal } from "./Modal";
import OptionSwitch from "./OptionSwitch";

export interface BodyMapDialogProps {
  value: BodyArea | null;
  onChange: (area: BodyArea | null) => void;
  onClose: () => void;
}

/** Chooses a body area on the drawing or in the list. Choosing it again clears it. */
export function BodyMapDialog({ value, onChange, onClose }: BodyMapDialogProps) {
  const { t } = useTranslation();
  const choose = (area: BodyArea | null) => onChange(area === value ? null : area);

  return (
    <Modal
      open
      onClose={onClose}
      title={t("bodyMap.title")}
      description={t("bodyMap.hint")}
      footer={
        <FormActions>
          <Button onClick={onClose}>{t("bodyMap.done")}</Button>
        </FormActions>
      }
    >
      <FormStack as="div">
        <BodyMap value={value} onChange={choose} />
        <OptionSwitch<BodyArea | "">
          options={BODY_AREAS}
          value={value ?? ""}
          onChange={(area) => choose(area || null)}
          label={t("bodyMap.title")}
          optionLabel={(area) => t(bodyAreaNameKey(area))}
        />
      </FormStack>
    </Modal>
  );
}
