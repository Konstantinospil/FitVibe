import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeasurementsPanel } from "../../src/components/profile/MeasurementsPanel";
import CalendarDayDetails from "../../src/components/tracking/CalendarDayDetails";
import { FastingPanel } from "../../src/components/tracking/FastingPanel";
import { TrackingConsentDialog } from "../../src/components/tracking/TrackingConsentDialog";
import { WeightImportDialog } from "../../src/components/tracking/WeightImportDialog";
import { addDays, localDateKey } from "../../src/lib/scheduling/sessionSchedule";
import { dayBounds } from "../../src/lib/tracking/tracking";
import Journal from "../../src/pages/Journal";
import { exportUserData, getCurrentUser, type UserProfile } from "../../src/services/accountApi";
import * as api from "../../src/services/api";
import * as tracking from "../../src/services/trackingApi";
import { downloadBlob } from "../../src/utils/downloadBlob";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key}(${Object.values(values).join("|")})` : key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  listEnabledMeasurementAttributes: vi.fn(),
  listMeasurementValues: vi.fn(),
  addMeasurementValue: vi.fn(),
}));
vi.mock("../../src/services/accountApi", async () => ({
  ...(await vi.importActual("../../src/services/accountApi")),
  getCurrentUser: vi.fn(),
  exportUserData: vi.fn(),
}));
vi.mock("../../src/services/trackingApi");
vi.mock("../../src/utils/downloadBlob");

const HOUR_MS = 3_600_000;
const now = Date.now();
const iso = (hoursAgo: number) => new Date(now - hoursAgo * HOUR_MS).toISOString();
const today = localDateKey(new Date());
const yesterday = localDateKey(addDays(new Date(), -1));

const apiError = (code: string) =>
  Object.assign(new Error("refused"), {
    isAxiosError: true,
    response: { data: { error: { code } } },
  });

const runningFast = (hoursAgo: number): tracking.Fast => ({
  id: "running",
  startedAt: iso(hoursAgo),
  endedAt: null,
  remindAt: iso(hoursAgo - 24),
});
const pastFast: tracking.Fast = {
  id: "past",
  startedAt: iso(64),
  endedAt: iso(48),
  remindAt: iso(40),
};
const weight = {
  id: "weight",
  key: "weight_kg",
  label: "Weight",
  unitType: "weight",
  granularity: "kg",
  minValue: 20,
  maxValue: 400,
  derivedOperator: null,
  latestValue: null,
} as api.MeasurementAttribute;

const GIVEN = {
  given: true,
  givenAt: "2026-12-25T10:00:00.000Z",
  eligible: true,
  minimumAgeYears: 13,
};
const NOT_GIVEN = { given: false, givenAt: null, eligible: true, minimumAgeYears: 13 };

const signInAs = (profile: Partial<UserProfile>) =>
  vi.mocked(getCurrentUser).mockResolvedValue(profile as UserProfile);

const Where = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
};

describe("daily tracking", () => {
  let client: QueryClient;
  const show = (ui: React.ReactNode, path = "/journal") =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={client}>
          {ui}
          <Where />
        </QueryClientProvider>
      </MemoryRouter>,
    );

  beforeEach(() => {
    client = createTestQueryClient();
    signInAs({ isAdult: true });
    vi.mocked(tracking.getTrackingConsent).mockResolvedValue(GIVEN);
    vi.mocked(tracking.listJournal).mockResolvedValue([]);
    vi.mocked(tracking.getRunningFast).mockResolvedValue(null);
    vi.mocked(tracking.listFasts).mockResolvedValue({ data: [], total: 0 });
    vi.mocked(tracking.listFastsInRange).mockResolvedValue([]);
    vi.mocked(tracking.listMeasurementsInRange).mockResolvedValue([]);
    vi.mocked(api.listEnabledMeasurementAttributes).mockResolvedValue([weight]);
    vi.mocked(api.listMeasurementValues).mockResolvedValue([]);
  });
  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.resetAllMocks();
  });

  describe("Consent (US-25.5)", () => {
    const agree = () => screen.findByRole("button", { name: "trackingConsent.agree" });
    const button = (name: string) => screen.getByRole("button", { name });

    it("asks before the Journal and fasting, and opens both after agreeing (AC01)", async () => {
      vi.mocked(tracking.getTrackingConsent).mockResolvedValue(NOT_GIVEN);
      vi.mocked(tracking.giveTrackingConsent).mockResolvedValue(GIVEN);
      show(<Journal />);
      const yes = await agree();
      for (const part of ["data", "purpose", "voluntary", "withdrawal"]) {
        expect(screen.getByText(`trackingConsent.${part}`)).toBeInTheDocument();
      }
      // Measurements typed by hand need no consent.
      expect(await screen.findByText("Weight")).toBeInTheDocument();
      expect(screen.queryByLabelText("journal.fields.mood")).not.toBeInTheDocument();
      expect(screen.queryByText("fasting.title")).not.toBeInTheDocument();
      expect(tracking.getRunningFast).not.toHaveBeenCalled();
      expect(tracking.giveTrackingConsent).not.toHaveBeenCalled();

      fireEvent.click(yes);
      expect(await screen.findByLabelText("journal.fields.mood")).toBeInTheDocument();
      expect(await screen.findByText("fasting.title")).toBeInTheDocument();
    });

    it("says when agreeing failed, and stays closed", async () => {
      vi.mocked(tracking.getTrackingConsent).mockResolvedValue(NOT_GIVEN);
      vi.mocked(tracking.giveTrackingConsent).mockRejectedValue(new Error("offline"));
      show(<Journal />);
      fireEvent.click(await agree());
      expect(await screen.findByText("trackingConsent.saveError")).toBeInTheDocument();
      expect(screen.queryByLabelText("journal.fields.mood")).not.toBeInTheDocument();
    });

    it("sends an account without a date of birth to Settings (AC04)", async () => {
      vi.mocked(tracking.getTrackingConsent).mockResolvedValue({
        ...NOT_GIVEN,
        eligible: false,
        minimumAgeYears: 16,
      });
      show(<Journal />);
      expect(await screen.findByText("trackingConsent.ageNeeded(16)")).toBeInTheDocument();
      expect(screen.queryByText("trackingConsent.agree")).not.toBeInTheDocument();
      fireEvent.click(button("trackingConsent.openSettings"));
      expect(screen.getByTestId("where")).toHaveTextContent("/settings");
    });

    describe("after the minimum age was raised above the athlete's (ADR-080)", () => {
      beforeEach(() => {
        vi.mocked(tracking.getTrackingConsent).mockResolvedValue({
          ...GIVEN,
          eligible: false,
          minimumAgeYears: 16,
        });
      });

      it("shows the entry, which can only be deleted", async () => {
        vi.mocked(tracking.listJournal).mockResolvedValue([
          { date: "2026-12-25", mood: 4, stress: null, sleepQuality: null },
        ]);
        vi.mocked(tracking.deleteJournal).mockResolvedValue(undefined);
        show(<Journal />);
        const mood = await screen.findByLabelText("journal.fields.mood");
        expect(mood).toHaveValue("4");
        expect(mood).toBeDisabled();
        expect(screen.getByText("trackingConsent.paused(16)")).toBeInTheDocument();
        expect(screen.queryByText("journal.save")).not.toBeInTheDocument();
        fireEvent.click(button("journal.delete"));
        await waitFor(() => expect(tracking.deleteJournal).toHaveBeenCalled());
        expect(tracking.saveJournal).not.toHaveBeenCalled();
      });

      it("closes the import but lets the athlete withdraw", async () => {
        const { unmount } = show(<WeightImportDialog onClose={vi.fn()} />);
        expect(await screen.findByText("trackingConsent.paused(16)")).toBeInTheDocument();
        expect(screen.queryByLabelText("weightImport.file")).not.toBeInTheDocument();
        unmount();
        show(<TrackingConsentDialog onClose={vi.fn()} />);
        expect(await screen.findByText("trackingConsent.withdraw")).toBeInTheDocument();
      });
    });

    it("asks in the weight import too", async () => {
      vi.mocked(tracking.getTrackingConsent).mockResolvedValue(NOT_GIVEN);
      vi.mocked(tracking.giveTrackingConsent).mockResolvedValue(GIVEN);
      show(<WeightImportDialog onClose={vi.fn()} />);
      const yes = await agree();
      expect(screen.queryByLabelText("weightImport.file")).not.toBeInTheDocument();
      fireEvent.click(yes);
      expect(await screen.findByLabelText("weightImport.file")).toBeInTheDocument();
    });

    it("asks again when saving shows that it was withdrawn elsewhere", async () => {
      vi.mocked(tracking.saveJournal).mockRejectedValue(apiError("E.CONSENT.REQUIRED"));
      show(<Journal />);
      const mood = await screen.findByLabelText("journal.fields.mood");
      vi.mocked(tracking.getTrackingConsent).mockResolvedValue(NOT_GIVEN);
      fireEvent.change(mood, { target: { value: "4" } });
      fireEvent.click(button("journal.save"));
      expect(await agree()).toBeInTheDocument();
    });

    it("offers the export, then withdraws (AC03)", async () => {
      const file = new Blob(["zip"]);
      vi.mocked(exportUserData).mockResolvedValue(file);
      vi.mocked(tracking.withdrawTrackingConsent).mockResolvedValue(undefined);
      const onClose = vi.fn();
      show(<TrackingConsentDialog onClose={onClose} />);
      expect(await screen.findByText("trackingConsent.withdrawWarning")).toBeInTheDocument();
      expect(screen.getByText(/^trackingConsent\.givenOn\(.*2026/)).toBeInTheDocument();

      fireEvent.click(button("settings.dataExport.download"));
      await waitFor(() =>
        expect(downloadBlob).toHaveBeenCalledWith(file, "fitvibe_user_export.zip"),
      );
      expect(tracking.withdrawTrackingConsent).not.toHaveBeenCalled();

      fireEvent.click(button("trackingConsent.withdraw"));
      expect(await screen.findByText("trackingConsent.withdrawn")).toBeInTheDocument();
      fireEvent.click(
        screen.getAllByRole("button", { name: "common.close" }).find((b) => b.textContent)!,
      );
      expect(onClose).toHaveBeenCalled();
    });

    it("keeps the dialog open and says so when withdrawing or the export failed", async () => {
      vi.mocked(exportUserData).mockRejectedValue(new Error("offline"));
      vi.mocked(tracking.withdrawTrackingConsent).mockRejectedValue(new Error("offline"));
      show(<TrackingConsentDialog onClose={vi.fn()} />);
      await screen.findByText("trackingConsent.withdrawWarning");
      fireEvent.click(button("settings.dataExport.download"));
      expect(await screen.findByText("settings.dataExport.error")).toBeInTheDocument();
      fireEvent.click(button("trackingConsent.withdraw"));
      expect(await screen.findByText("trackingConsent.saveError")).toBeInTheDocument();
    });
  });

  describe("Journal (US-25.1)", () => {
    it("saves only what was chosen", async () => {
      show(<Journal />);
      const mood = await screen.findByLabelText("journal.fields.mood");
      const save = screen.getByRole("button", { name: "journal.save" });
      expect(save).toBeDisabled();

      fireEvent.change(mood, { target: { value: "4" } });
      fireEvent.click(save);

      expect(await screen.findByText("journal.saved")).toBeInTheDocument();
      expect(tracking.saveJournal).toHaveBeenCalledWith(today, {
        mood: 4,
        stress: null,
        sleepQuality: null,
      });
    });

    it("deletes an entry once everything is cleared", async () => {
      vi.mocked(tracking.listJournal).mockResolvedValue([
        { date: today, mood: 2, stress: null, sleepQuality: null },
      ]);
      show(<Journal />);
      const mood = await screen.findByLabelText("journal.fields.mood");
      expect(mood).toHaveValue("2");

      fireEvent.change(mood, { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "journal.save" }));

      await waitFor(() => expect(tracking.deleteJournal).toHaveBeenCalledWith(today));
      expect(tracking.saveJournal).not.toHaveBeenCalled();
    });

    it("moves to earlier days and never past today", async () => {
      show(<Journal />);
      const next = screen.getByRole("button", { name: "calendarSurface.navigation.nextDay" });
      expect(next).toBeDisabled();

      fireEvent.click(
        screen.getByRole("button", { name: "calendarSurface.navigation.previousDay" }),
      );
      expect(screen.getByTestId("where")).toHaveTextContent(`/journal?date=${yesterday}`);
      await waitFor(() =>
        expect(tracking.listJournal).toHaveBeenCalledWith({ from: yesterday, to: yesterday }),
      );
    });

    it.each(["2999-01-01", "2026-02-31", "nonsense"])("opens today for ?date=%s", (date) => {
      show(<Journal />, `/journal?date=${date}`);
      expect(screen.getByLabelText("journal.day")).toHaveValue(today);
    });

    it("shows and records measurements as of the chosen day", async () => {
      show(<MeasurementsPanel day={yesterday} />);
      fireEvent.click(await screen.findByRole("button", { name: "measurements.addFor(Weight)" }));
      expect(api.listEnabledMeasurementAttributes).toHaveBeenCalledWith(
        "bio",
        "en",
        dayBounds(yesterday).to,
      );
      expect(screen.getByLabelText("measurements.date")).toHaveValue(yesterday);
    });
  });

  describe("fasting (US-25.3)", () => {
    it("starts a fast and shows the health note", async () => {
      show(<FastingPanel />);
      fireEvent.click(await screen.findByRole("button", { name: "fasting.start" }));
      await waitFor(() => expect(tracking.startFast).toHaveBeenCalledWith());
      expect(screen.getByText("fasting.healthNote")).toBeInTheDocument();
      expect(screen.queryByText("fasting.reminder")).not.toBeInTheDocument();
    });

    it("shows the note after 24 hours and lets the fast go on", async () => {
      vi.mocked(tracking.getRunningFast).mockResolvedValue(runningFast(25));
      show(<FastingPanel />);
      expect(await screen.findByText("fasting.reminder")).toBeInTheDocument();
      expect(screen.getByText("fasting.length(25|0)")).toBeInTheDocument();
      expect(tracking.endFast).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "fasting.end" }));
      await waitFor(() => expect(tracking.endFast).toHaveBeenCalledWith("running"));
    });

    it("comes before the measurements for an adult", async () => {
      show(<Journal />);
      await screen.findByText("fasting.healthNote");
      const titles = screen.getAllByRole("heading").map((heading) => heading.textContent);
      expect(titles.indexOf("fasting.title")).toBeLessThan(titles.indexOf("measurements.title"));
    });

    it("isn't there for a restricted account", async () => {
      signInAs({ isAdult: false });
      show(<Journal />);
      await screen.findByText("measurements.choose");
      expect(screen.queryByText("fasting.title")).not.toBeInTheDocument();
      expect(tracking.getRunningFast).not.toHaveBeenCalled();
    });

    it("sends only the corrected time and names an overlap", async () => {
      vi.mocked(tracking.listFasts).mockResolvedValue({ data: [pastFast], total: 1 });
      vi.mocked(tracking.updateFast).mockRejectedValue(apiError("FAST_OVERLAPS"));
      show(<FastingPanel />);
      fireEvent.click(await screen.findByRole("button", { name: /^fasting.correctNamed/ }));
      const dialog = within(screen.getByRole("dialog"));
      const day = localDateKey(addDays(new Date(pastFast.startedAt), -1));
      fireEvent.change(dialog.getByLabelText("fasting.started"), {
        target: { value: `${day}T08:00` },
      });
      fireEvent.click(dialog.getByRole("button", { name: "common.save" }));

      expect(await dialog.findByText("fasting.errors.FAST_OVERLAPS")).toBeInTheDocument();
      expect(tracking.updateFast).toHaveBeenCalledWith("past", {
        startedAt: new Date(`${day}T08:00`).toISOString(),
        endedAt: undefined,
      });
    });

    it("deletes a fast only after a second step", async () => {
      vi.mocked(tracking.listFasts).mockResolvedValue({ data: [pastFast], total: 1 });
      show(<FastingPanel />);
      fireEvent.click(await screen.findByRole("button", { name: /^fasting.correctNamed/ }));
      expect(tracking.deleteFast).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "fasting.delete" }));
      await waitFor(() => expect(tracking.deleteFast).toHaveBeenCalledWith("past"));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });
  });

  describe("weight import (US-25.2)", () => {
    const choose = (content = "date,weight\n2026-12-01,80") => {
      const file = new File([content], "weight.csv", { type: "text/csv" });
      // jsdom's File has no text().
      Object.defineProperty(file, "text", { value: () => Promise.resolve(content) });
      fireEvent.change(screen.getByLabelText("weightImport.file"), { target: { files: [file] } });
    };

    // jsdom doesn't see files set by a test, so its own "required" check would block a click.
    const submit = (button: HTMLElement) => fireEvent.submit(button.closest("form")!);

    it("previews first, names bad lines and saves on confirmation", async () => {
      const report = {
        ready: 2,
        alreadyRecorded: 1,
        errors: [{ line: 4, reason: "future_date" as const }],
      };
      vi.mocked(tracking.importWeights).mockResolvedValue(report);
      show(<WeightImportDialog onClose={vi.fn()} />);
      await screen.findByLabelText("weightImport.file");
      choose();
      submit(screen.getByRole("button", { name: "weightImport.check" }));

      expect(await screen.findByText("weightImport.preview(2|1|1)")).toBeInTheDocument();
      expect(
        screen.getByText("weightImport.row(4|weightImport.reasons.future_date)"),
      ).toBeInTheDocument();
      expect(tracking.importWeights).toHaveBeenCalledTimes(1);
      expect(vi.mocked(tracking.importWeights).mock.calls[0][1]).toBe(false);

      submit(screen.getByRole("button", { name: "weightImport.import(2)" }));
      expect(await screen.findByText("weightImport.done(2|1|1)")).toBeInTheDocument();
      expect(vi.mocked(tracking.importWeights).mock.calls[1][1]).toBe(true);
    });

    it("checks again after the unit changed", async () => {
      vi.mocked(tracking.importWeights).mockResolvedValue({
        ready: 1,
        alreadyRecorded: 0,
        errors: [],
      });
      show(<WeightImportDialog onClose={vi.fn()} />);
      await screen.findByLabelText("weightImport.file");
      choose();
      submit(screen.getByRole("button", { name: "weightImport.check" }));
      await screen.findByRole("button", { name: "weightImport.import(1)" });

      fireEvent.change(screen.getByLabelText("weightImport.unit"), { target: { value: "lb" } });
      expect(screen.getByRole("button", { name: "weightImport.check" })).toBeEnabled();
    });

    it("explains a file without the needed columns", async () => {
      vi.mocked(tracking.importWeights).mockRejectedValue(apiError("WEIGHT_IMPORT_COLUMNS"));
      show(<WeightImportDialog onClose={vi.fn()} />);
      await screen.findByLabelText("weightImport.file");
      choose("a,b");
      submit(screen.getByRole("button", { name: "weightImport.check" }));
      expect(
        await screen.findByText("weightImport.errors.WEIGHT_IMPORT_COLUMNS"),
      ).toBeInTheDocument();
    });
  });

  describe("day details (US-25.4-AC03)", () => {
    it("lists the entry, measurements and fasts and opens the day", async () => {
      vi.mocked(tracking.listJournal).mockResolvedValue([
        { date: yesterday, mood: 1, stress: null, sleepQuality: 5 },
      ]);
      vi.mocked(tracking.listMeasurementsInRange).mockResolvedValue([
        {
          id: "m",
          category: "bio",
          key: "weight_kg",
          label: "Weight",
          unitType: "weight",
          granularity: "kg",
          valueNumber: 80.5,
          measuredAt: iso(24),
        },
      ]);
      vi.mocked(tracking.listFastsInRange).mockResolvedValue([pastFast]);
      show(<CalendarDayDetails day={yesterday} />);

      expect(
        await screen.findByText(
          "journal.summary(journal.fields.mood|journal.scales.mood.1) · " +
            "journal.summary(journal.fields.sleepQuality|journal.scales.sleepQuality.5)",
        ),
      ).toBeInTheDocument();
      expect(await screen.findByText("journal.summary(Weight|80.5 kg)")).toBeInTheDocument();
      expect(await screen.findByText("fasting.length(16|0)")).toBeInTheDocument();
      expect(tracking.listFastsInRange).toHaveBeenCalledWith(dayBounds(yesterday));

      fireEvent.click(screen.getByRole("button", { name: "calendarSurface.marks.openJournal" }));
      expect(screen.getByTestId("where")).toHaveTextContent(`/journal?date=${yesterday}`);
    });

    it("doesn't ask for fasts of a restricted account", async () => {
      signInAs({ isAdult: false });
      show(<CalendarDayDetails day={yesterday} />);
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(tracking.listJournal).toHaveBeenCalled();
      expect(tracking.listFastsInRange).not.toHaveBeenCalled();
    });

    it("asks for nothing on a day to come", () => {
      show(<CalendarDayDetails day={localDateKey(addDays(new Date(), 1))} />);
      expect(tracking.listJournal).not.toHaveBeenCalled();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });
});
