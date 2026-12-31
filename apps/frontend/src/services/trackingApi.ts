import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import { apiClient } from "./httpApi";
import type { MeasurementUnitType } from "./measurementsApi";

/** Journal, fasting, weight import, progress photos and the calendar's day data (FR-018). */

export interface JournalValues {
  mood: number | null;
  stress: number | null;
  sleepQuality: number | null;
}
export interface JournalEntry extends JournalValues {
  /** The athlete's calendar day, `YYYY-MM-DD`. */
  date: string;
}

export interface Fast {
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** From here on a running fast shows the reminder. */
  remindAt: string;
}

export interface RecordedMeasurement {
  id: string;
  category: "bio" | "perf";
  key: string;
  label: string;
  unitType: MeasurementUnitType;
  granularity: string;
  valueNumber: number;
  measuredAt: string;
}

export interface SessionMark {
  sessionId: string;
  plannedAt: string;
  cardio: boolean;
  bodyAreas: Partial<Record<string, number>>;
}

export type WeightRowProblem =
  | "missing_value"
  | "invalid_date"
  | "future_date"
  | "duplicate_date"
  | "not_a_number"
  | "out_of_range";

export interface WeightImportReport {
  ready: number;
  alreadyRecorded: number;
  errors: Array<{ line: number; reason: WeightRowProblem }>;
}

/** A photo of the athlete for one day; only they can see it (ADR-071). */
export interface ProgressPhoto {
  id: string;
  fileUrl: string;
  /** The athlete's calendar day, `YYYY-MM-DD`. */
  takenOn: string;
  createdAt: string;
}

/** Two bounds, both included. */
export interface Range {
  from: string;
  to: string;
}

/** The athlete's consent to daily tracking (ADR-068). */
export interface TrackingConsent {
  given: boolean;
  givenAt: string | null;
  /** Whether the date of birth allows consent; false without one. */
  eligible: boolean;
  minimumAgeYears: number;
}

const CONSENT_PATH = "/api/v1/consent/daily-tracking";

export async function getTrackingConsent(): Promise<TrackingConsent> {
  return (await apiClient.get<{ consent: TrackingConsent }>(CONSENT_PATH)).data.consent;
}

/** Agrees to the text this app shows. */
export async function giveTrackingConsent(): Promise<TrackingConsent> {
  const res = await apiClient.post<{ consent: TrackingConsent }>(CONSENT_PATH, {
    version: TRAINING_DATA_CONFIG.trackingConsentVersion,
  });
  return res.data.consent;
}

/** Withdraws and deletes Journal entries, fasts, imported weights and progress photos. */
export async function withdrawTrackingConsent(): Promise<void> {
  await apiClient.delete(CONSENT_PATH);
}

export async function listJournal(range: Range): Promise<JournalEntry[]> {
  const res = await apiClient.get<{ entries: JournalEntry[] }>("/api/v1/journal", {
    params: range,
  });
  return res.data.entries;
}

export async function saveJournal(date: string, values: JournalValues): Promise<JournalEntry> {
  const res = await apiClient.put<{ entry: JournalEntry }>(`/api/v1/journal/${date}`, values);
  return res.data.entry;
}

export async function deleteJournal(date: string): Promise<void> {
  await apiClient.delete(`/api/v1/journal/${date}`);
}

export async function getRunningFast(): Promise<Fast | null> {
  return (await apiClient.get<{ fast: Fast | null }>("/api/v1/fasts/running")).data.fast;
}

export async function listFasts(page: {
  limit: number;
  offset: number;
}): Promise<{ data: Fast[]; total: number }> {
  return (await apiClient.get<{ data: Fast[]; total: number }>("/api/v1/fasts", { params: page }))
    .data;
}

export async function listFastsInRange(range: Range): Promise<Fast[]> {
  return (await apiClient.get<{ fasts: Fast[] }>("/api/v1/fasts/range", { params: range })).data
    .fasts;
}

export async function startFast(startedAt?: string): Promise<Fast> {
  return (await apiClient.post<{ fast: Fast }>("/api/v1/fasts", startedAt ? { startedAt } : {}))
    .data.fast;
}

export async function endFast(id: string): Promise<Fast> {
  return (await apiClient.post<{ fast: Fast }>(`/api/v1/fasts/${id}/end`)).data.fast;
}

export async function updateFast(
  id: string,
  times: { startedAt?: string; endedAt?: string },
): Promise<Fast> {
  return (await apiClient.patch<{ fast: Fast }>(`/api/v1/fasts/${id}`, times)).data.fast;
}

export async function deleteFast(id: string): Promise<void> {
  await apiClient.delete(`/api/v1/fasts/${id}`);
}

export async function listMeasurementsInRange(
  range: Range,
  lang: string,
): Promise<RecordedMeasurement[]> {
  const res = await apiClient.get<{ values: RecordedMeasurement[] }>(
    "/api/v1/measurements/values",
    { params: { ...range, lang } },
  );
  return res.data.values;
}

export async function listSessionMarks(range: Range): Promise<SessionMark[]> {
  return (
    await apiClient.get<{ marks: SessionMark[] }>("/api/v1/sessions/marks", { params: range })
  ).data.marks;
}

/** Checks a weight file; with `save` it also records the valid rows. */
export async function importWeights(
  file: { content: string; unit: "kg" | "lb" },
  save: boolean,
): Promise<WeightImportReport> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const path = `/api/v1/measurements/weight-import${save ? "" : "/preview"}`;
  return (await apiClient.post<WeightImportReport>(path, { ...file, timeZone })).data;
}

const PHOTOS_PATH = "/api/v1/users/me/body-progress/photos";

/** One page of progress photos, newest day first; with `day`, only that day's. */
export async function listProgressPhotos(page: {
  day?: string;
  limit: number;
  offset: number;
}): Promise<{ photos: ProgressPhoto[]; total: number }> {
  const res = await apiClient.get<{ photos: ProgressPhoto[]; total: number }>(PHOTOS_PATH, {
    params: page,
  });
  return res.data;
}

export async function addProgressPhoto(takenOn: string, photo: File): Promise<ProgressPhoto> {
  const formData = new FormData();
  formData.append("takenOn", takenOn);
  formData.append("photo", photo);
  const res = await apiClient.post<ProgressPhoto>(PHOTOS_PATH, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function deleteProgressPhoto(id: string): Promise<void> {
  await apiClient.delete(`${PHOTOS_PATH}/${id}`);
}
