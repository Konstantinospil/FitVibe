import type React from "react";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, InputControl } from "@fitvibe/ui";
import { ConfirmDialog } from "../ConfirmDialog";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { ImageFilePicker } from "../composites/ImageFilePicker";
import { Modal } from "../composites/Modal";
import { Pager } from "../composites/Pager";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { TrackingConsentGate } from "./TrackingConsentGate";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { readImagePreview } from "../../lib/media/imageFile";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import { dayFromKey, localDateKey } from "../../lib/scheduling/sessionSchedule";
import {
  PHOTO_MESSAGE_VALUES,
  PHOTO_PROBLEM_KEYS,
  photoUploadErrorKey,
} from "../../lib/sessions/workoutPhoto";
import {
  addProgressPhoto,
  deleteProgressPhoto,
  listProgressPhotos,
  type ProgressPhoto,
} from "../../services/trackingApi";

/** Under the measurements' key, so withdrawing the consent refreshes the photos too. */
const PHOTOS_QUERY_KEY = [...MEASUREMENTS_QUERY_KEY, "photos"] as const;

const PROBLEM_KEYS = { ...PHOTO_PROBLEM_KEYS, unreadable: "progressPhotos.unreadable" } as const;

/** Chooses one image and the day it belongs to, and shows it before it is sent. */
const AddPhotoForm: React.FC<{ day?: string; onClose: () => void }> = ({ day, onClose }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const today = localDateKey(new Date());
  const [takenOn, setTakenOn] = useState(day ?? today);
  const [chosen, setChosen] = useState<{ file: File; preview: string } | null>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEM_KEYS | null>(null);
  const invalidDay = !takenOn || takenOn > today;

  const save = useMutation({
    mutationFn: (file: File) => addProgressPhoto(takenOn, file),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PHOTOS_QUERY_KEY });
      onClose();
    },
  });

  const choose = async (file: File) => {
    save.reset();
    setProblem(null);
    try {
      setChosen({ file, preview: await readImagePreview(file) });
    } catch {
      setChosen(null);
      setProblem("unreadable");
    }
  };

  const failedKey = save.isError ? photoUploadErrorKey(save.error) : null;
  const errorKey = problem ? PROBLEM_KEYS[problem] : failedKey;

  return (
    <FormStack
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen && !invalidDay) {
          save.mutate(chosen.file);
        }
      }}
    >
      <p className="typography-supporting text-secondary">
        {t("workoutResult.photo.help", PHOTO_MESSAGE_VALUES)}
      </p>
      {chosen ? (
        <img className="workout-photo" src={chosen.preview} alt={t("progressPhotos.previewAlt")} />
      ) : null}
      <label className="form-label">
        <span className="form-label-text">{t("progressPhotos.day")}</span>
        <InputControl
          type="date"
          max={today}
          value={takenOn}
          variant={invalidDay ? "error" : "default"}
          aria-invalid={invalidDay ? "true" : undefined}
          onChange={(event) => setTakenOn(event.target.value)}
        />
      </label>
      {invalidDay ? (
        <FormFeedback tone="danger">{t("progressPhotos.invalidDay")}</FormFeedback>
      ) : null}
      {errorKey ? (
        <FormFeedback tone="danger">{t(errorKey, PHOTO_MESSAGE_VALUES)}</FormFeedback>
      ) : null}
      <FormActions>
        <ImageFilePicker
          label={t(chosen ? "progressPhotos.chooseOther" : "progressPhotos.choose")}
          disabled={save.isPending}
          onSelect={(file) => void choose(file)}
          onReject={(reason) => {
            setChosen(null);
            setProblem(reason);
          }}
        />
        <Button type="submit" isLoading={save.isPending} disabled={!chosen || invalidDay}>
          {t("progressPhotos.save")}
        </Button>
      </FormActions>
    </FormStack>
  );
};

/**
 * The athlete's progress photos inside the measurements (ADR-071): those of one
 * day in the Journal, all of them in Settings. Adding one asks for the consent to
 * daily tracking first; seeing and deleting them never does.
 */
export const ProgressPhotos: React.FC<{ day?: string }> = ({ day }) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<ProgressPhoto | null>(null);
  const [confirming, setConfirming] = useState(false);
  const pageSize = TRAINING_DATA_CONFIG.progressPhotoPageSize;

  const photos = useQuery({
    queryKey: [...PHOTOS_QUERY_KEY, day, offset],
    queryFn: () => listProgressPhotos({ day, limit: pageSize, offset }),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (photo: ProgressPhoto) => deleteProgressPhoto(photo.id),
    onSuccess: async () => {
      setConfirming(false);
      setShown(null);
      // The page may have held only this photo.
      setOffset(0);
      await queryClient.invalidateQueries({ queryKey: PHOTOS_QUERY_KEY });
    },
  });
  const dateOf = (photo: ProgressPhoto) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" }).format(dayFromKey(photo.takenOn));

  return (
    <FormStack as="div">
      <h3 className="typography-card-title">{t("progressPhotos.title")}</h3>
      {photos.isError ? (
        <RetryErrorPanel
          message={t("progressPhotos.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void photos.refetch()}
          isRetrying={photos.isFetching}
        />
      ) : !photos.data ? (
        <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
      ) : photos.data.photos.length === 0 ? (
        <p className="typography-supporting text-secondary">
          {t(day ? "progressPhotos.emptyDay" : "progressPhotos.empty")}
        </p>
      ) : (
        <>
          <ul className="progress-photos">
            {photos.data.photos.map((photo) => (
              <li key={photo.id}>
                <button type="button" onClick={() => setShown(photo)}>
                  <img
                    src={photo.fileUrl}
                    loading="lazy"
                    alt={t("progressPhotos.open", { date: dateOf(photo) })}
                  />
                </button>
              </li>
            ))}
          </ul>
          {photos.data.total > pageSize ? (
            <Pager
              offset={offset}
              pageSize={pageSize}
              hasNext={offset + pageSize < photos.data.total}
              onChange={setOffset}
            />
          ) : null}
        </>
      )}
      <FormActions>
        <Button type="button" variant="secondary" onClick={() => setAdding(true)}>
          {t("progressPhotos.add")}
        </Button>
      </FormActions>
      {adding ? (
        <Modal open width="md" title={t("progressPhotos.add")} onClose={() => setAdding(false)}>
          <TrackingConsentGate onLeave={() => setAdding(false)}>
            <AddPhotoForm day={day} onClose={() => setAdding(false)} />
          </TrackingConsentGate>
        </Modal>
      ) : null}
      {shown && !confirming ? (
        <Modal
          open
          width="lg"
          title={dateOf(shown)}
          onClose={() => setShown(null)}
          footer={
            <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
              {t("progressPhotos.delete")}
            </Button>
          }
        >
          <img
            className="workout-photo"
            src={shown.fileUrl}
            alt={t("progressPhotos.alt", { date: dateOf(shown) })}
          />
        </Modal>
      ) : null}
      <ConfirmDialog
        isOpen={confirming}
        title={t("progressPhotos.deleteTitle")}
        message={t("progressPhotos.deleteMessage")}
        confirmLabel={t("progressPhotos.delete")}
        variant="danger"
        isConfirming={remove.isPending}
        error={remove.isError ? t("progressPhotos.deleteError") : null}
        onConfirm={() => shown && remove.mutate(shown)}
        onCancel={() => {
          setConfirming(false);
          remove.reset();
        }}
      />
    </FormStack>
  );
};
