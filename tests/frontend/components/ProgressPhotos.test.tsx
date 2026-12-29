import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressPhotos } from "../../src/components/tracking/ProgressPhotos";
import { TRAINING_DATA_CONFIG } from "../../src/config/trainingSurfaces";
import { addDays, localDateKey } from "../../src/lib/scheduling/sessionSchedule";
import * as tracking from "../../src/services/trackingApi";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
vi.mock("../../src/services/trackingApi");

const PAGE = TRAINING_DATA_CONFIG.progressPhotoPageSize;
const today = localDateKey(new Date());
const yesterday = localDateKey(addDays(new Date(), -1));
const photo = (id: string, takenOn = "2026-12-01"): tracking.ProgressPhoto => ({
  id,
  fileUrl: `/api/v1/users/me/body-progress/photos/${id}`,
  takenOn,
  createdAt: `${takenOn}T10:00:00.000Z`,
});
const image = new File(["bytes"], "me.png", { type: "image/png" });

/** Progress photos in the Measurements section (US-25.6-AC02). */
describe("ProgressPhotos", () => {
  let client: QueryClient;
  const show = (day?: string) =>
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <ProgressPhotos day={day} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
  const press = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  const choose = async (file = image) =>
    fireEvent.change(await screen.findByLabelText("progressPhotos.choose"), {
      target: { files: [file] },
    });

  beforeEach(() => {
    client = createTestQueryClient();
    vi.mocked(tracking.getTrackingConsent).mockResolvedValue({
      given: true,
      givenAt: "2026-12-27T10:00:00.000Z",
      eligible: true,
      minimumAgeYears: 13,
    });
    vi.mocked(tracking.listProgressPhotos).mockResolvedValue({ photos: [photo("a")], total: 1 });
    vi.mocked(tracking.addProgressPhoto).mockResolvedValue(photo("b"));
    vi.mocked(tracking.deleteProgressPhoto).mockResolvedValue();
  });
  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.resetAllMocks();
  });

  it("asks for one day in the Journal and for all photos in Settings", async () => {
    const { unmount } = show(yesterday);
    await screen.findByRole("button", { name: "progressPhotos.open" });
    expect(tracking.listProgressPhotos).toHaveBeenLastCalledWith({
      day: yesterday,
      limit: PAGE,
      offset: 0,
    });
    unmount();
    show();
    await waitFor(() =>
      expect(tracking.listProgressPhotos).toHaveBeenLastCalledWith({
        day: undefined,
        limit: PAGE,
        offset: 0,
      }),
    );
  });

  it("says when there is none, and offers another try after an error", async () => {
    vi.mocked(tracking.listProgressPhotos).mockResolvedValueOnce({ photos: [], total: 0 });
    const { unmount } = show(yesterday);
    expect(await screen.findByText("progressPhotos.emptyDay")).toBeInTheDocument();
    unmount();

    vi.mocked(tracking.listProgressPhotos).mockRejectedValueOnce(new Error("offline"));
    show();
    expect(await screen.findByText("progressPhotos.loadError")).toBeInTheDocument();
    await press("actions.retry");
    expect(await screen.findByRole("button", { name: "progressPhotos.open" })).toBeInTheDocument();
  });

  it("turns pages when there are more photos than one page holds", async () => {
    vi.mocked(tracking.listProgressPhotos).mockResolvedValue({
      photos: [photo("a")],
      total: PAGE + 1,
    });
    show();
    await press("actions.next");
    await waitFor(() =>
      expect(tracking.listProgressPhotos).toHaveBeenLastCalledWith(
        expect.objectContaining({ offset: PAGE }),
      ),
    );
  });

  it("shows the chosen photo before saving it for the day", async () => {
    show(yesterday);
    await press("progressPhotos.add");
    await choose();
    expect(await screen.findByAltText("progressPhotos.previewAlt")).toBeInTheDocument();
    expect(screen.getByLabelText("progressPhotos.day")).toHaveValue(yesterday);
    expect(tracking.addProgressPhoto).not.toHaveBeenCalled();

    await press("progressPhotos.save");
    await waitFor(() => expect(tracking.addProgressPhoto).toHaveBeenCalledWith(yesterday, image));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("refuses a wrong file and a day in the future, and explains a failed upload", async () => {
    show();
    await press("progressPhotos.add");
    await choose(new File(["text"], "note.txt", { type: "text/plain" }));
    expect(await screen.findByText("workoutResult.photo.invalidType")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "progressPhotos.save" });
    expect(save).toBeDisabled();

    await choose();
    await waitFor(() => expect(save).toBeEnabled());
    const day = screen.getByLabelText("progressPhotos.day");
    fireEvent.change(day, { target: { value: localDateKey(addDays(new Date(), 1)) } });
    expect(screen.getByText("progressPhotos.invalidDay")).toBeInTheDocument();
    expect(save).toBeDisabled();

    fireEvent.change(day, { target: { value: today } });
    vi.mocked(tracking.addProgressPhoto).mockRejectedValue(new Error("offline"));
    fireEvent.click(save);
    expect(await screen.findByText("workoutResult.photo.uploadError")).toBeInTheDocument();
  });

  it("asks for the consent before the form, but shows saved photos without it", async () => {
    vi.mocked(tracking.getTrackingConsent).mockResolvedValue({
      given: false,
      givenAt: null,
      eligible: true,
      minimumAgeYears: 13,
    });
    show();
    expect(await screen.findByRole("button", { name: "progressPhotos.open" })).toBeInTheDocument();
    await press("progressPhotos.add");
    expect(
      await screen.findByRole("button", { name: "trackingConsent.agree" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("progressPhotos.choose")).not.toBeInTheDocument();
  });

  it("deletes a photo only after a confirmation, and says when that failed", async () => {
    show();
    await press("progressPhotos.open");
    expect(screen.getByAltText("progressPhotos.alt")).toBeInTheDocument();
    await press("progressPhotos.delete");
    expect(screen.getByText("progressPhotos.deleteMessage")).toBeInTheDocument();
    expect(tracking.deleteProgressPhoto).not.toHaveBeenCalled();

    vi.mocked(tracking.deleteProgressPhoto).mockRejectedValueOnce(new Error("offline"));
    await press("progressPhotos.delete");
    expect(await screen.findByText("progressPhotos.deleteError")).toBeInTheDocument();
    await press("progressPhotos.delete");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(tracking.deleteProgressPhoto).toHaveBeenLastCalledWith("a");
  });
});
