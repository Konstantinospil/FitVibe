import type React from "react";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import { FormFeedback } from "../composites/FormStack";
import { exportUserData } from "../../services/accountApi";
import { downloadBlob } from "../../utils/downloadBlob";

const EXPORT_FILE_NAME = "fitvibe_user_export.zip";
const TOO_MANY_REQUESTS = 429;

/**
 * Downloads everything FitVibe stores about the athlete (US-6.1, ADR-076). Its texts
 * are in the Settings bundle, so it can only be used on that page.
 */
export const DataExportButton: React.FC = () => {
  const { t } = useTranslation();
  const download = useMutation({
    mutationFn: async () => downloadBlob(await exportUserData(), EXPORT_FILE_NAME),
  });
  const limited =
    axios.isAxiosError(download.error) && download.error.response?.status === TOO_MANY_REQUESTS;

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        isLoading={download.isPending}
        onClick={() => download.mutate()}
      >
        {t("settings.dataExport.download")}
      </Button>
      {download.isError ? (
        <FormFeedback tone="danger">
          {t(limited ? "settings.dataExport.tooMany" : "settings.dataExport.error")}
        </FormFeedback>
      ) : null}
    </>
  );
};
