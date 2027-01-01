import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Settings from "../../src/pages/Settings";
import * as api from "../../src/services/api";
import { CURRENT_USER_QUERY_KEY } from "../../src/lib/auth/useCurrentUserId";
import * as trackingApi from "../../src/services/trackingApi";
import * as vibeApi from "../../src/lib/vibeform/api";

vi.mock("../../src/hooks/useCookieConsent", () => ({
  useCookieConsent: () => ({
    dialog: cookieDialog,
    consentStatus: {
      hasConsent: true,
      consent: {
        essential: true,
        preferences: false,
        analytics: false,
        marketing: false,
        version: "v1",
        updatedAt: "now",
      },
    },
    isLoading: false,
    error: null,
    savePreferences: vi.fn(),
    refreshStatus: vi.fn(),
  }),
}));
import { cookieDialog } from "../helpers/cookieDialog";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

const { changeLanguage, loadLanguageTranslations } = vi.hoisted(() => ({
  changeLanguage: vi.fn().mockResolvedValue(undefined),
  loadLanguageTranslations: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { changeLanguage, language: "en" },
  }),
}));

vi.mock("../../src/i18n/config", () => ({
  loadLanguageTranslations,
  ensurePageStringsLoaded: () => Promise.resolve(),
}));

vi.mock("../../src/services/trackingApi");
vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    updateProfile: vi.fn(),
    getUserPreferences: vi.fn(),
    updateUserPreferences: vi.fn(),
    getPrivacySettings: vi.fn(),
    updatePrivacySettings: vi.fn(),
    get2FAStatus: vi.fn(),
    uploadAvatar: vi.fn(),
    deleteAvatar: vi.fn(),
    listEnabledMeasurementAttributes: vi.fn(),
  };
});

vi.mock("../../src/lib/vibeform/api", () => ({
  getMyVibeformProfile: vi.fn(),
  updateMyVibeformPreferences: vi.fn(),
}));

describe("Settings", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    changeLanguage.mockClear();
    loadLanguageTranslations.mockClear();
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "Athlete",
      alias: "athlete",
      bio: "Training",
      weight: 75,
      weightUnit: "kg",
      fitnessLevel: "intermediate",
      trainingFrequency: "3_4_per_week",
    });
    vi.mocked(api.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    vi.mocked(api.getPrivacySettings).mockResolvedValue({
      defaultVisibility: "private",
      allowFollowers: true,
      showEmail: false,
      showWeight: false,
      showFitnessLevel: false,
      showOnLeaderboard: false,
    });
    vi.mocked(api.get2FAStatus).mockResolvedValue({ enabled: true });
    vi.mocked(trackingApi.listProgressPhotos).mockResolvedValue({ photos: [], total: 0 });
    vi.mocked(trackingApi.getTrackingConsent).mockResolvedValue({
      given: true,
      givenAt: "2026-12-25T10:00:00.000Z",
      eligible: true,
      minimumAgeYears: 13,
    });
    vi.mocked(api.uploadAvatar).mockResolvedValue({
      success: true,
      fileUrl: "/api/v1/users/avatar/u1",
      bytes: 128,
      mimeType: "image/png",
      updatedAt: "2026-10-10T00:00:00.000Z",
      preview: "data:image/png;base64,preview",
    });
    vi.mocked(api.deleteAvatar).mockResolvedValue();
    vi.mocked(api.listEnabledMeasurementAttributes).mockResolvedValue([]);
    vi.mocked(vibeApi.getMyVibeformProfile).mockResolvedValue({
      preferences: {
        templateCode: "flow",
        templateVersion: 1,
        bodyProfile: "balanced",
        motionEnabled: true,
        useBodyMeasurements: false,
      },
      metrics: {
        intelligence: 0.4,
        regeneration: 0.5,
        agility: 0.6,
        explosivity: 0.7,
        endurance: 0.8,
        strength: 0.9,
        upperBodyLoad: 0.5,
        lowerBodyLoad: 0.5,
        bmi: null,
        heightCm: null,
      },
      calculationVersion: "2",
      calculatedAt: "2026-10-04T00:00:00.000Z",
    });
    vi.mocked(vibeApi.updateMyVibeformPreferences).mockResolvedValue({
      templateCode: "flow",
      templateVersion: 1,
      bodyProfile: "hip-dominant",
      motionEnabled: false,
      useBodyMeasurements: false,
    });
    vi.mocked(api.updateProfile).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "Updated",
    });
    vi.mocked(api.updateUserPreferences).mockResolvedValue({
      language: "de",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    vi.mocked(api.updatePrivacySettings).mockResolvedValue({
      defaultVisibility: "private",
      allowFollowers: false,
      showEmail: false,
      showWeight: false,
      showFitnessLevel: false,
      showOnLeaderboard: false,
    });
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  // Panels that load later announce their own status, so look among all of them.
  const statusMessages = () => screen.queryAllByRole("status").map((status) => status.textContent);

  const renderSettings = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Settings />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("loads only supported canonical Settings sections", async () => {
    renderSettings();
    expect(await screen.findByDisplayValue("Athlete")).toBeInTheDocument();
    expect(screen.getByText("settings.preferences.title")).toBeInTheDocument();
    expect(screen.getByText("settings.privacy.title")).toBeInTheDocument();
    // Far down the page, so it loads on its own.
    expect(await screen.findByText("settings.security.enabled")).toBeInTheDocument();
  });

  it("shows the panels together once every section has loaded, so none is pushed down", async () => {
    let resolveProfile!: (value: Awaited<ReturnType<typeof api.getCurrentUser>>) => void;
    vi.mocked(api.getCurrentUser).mockReturnValue(
      new Promise((resolve) => {
        resolveProfile = resolve;
      }),
    );
    renderSettings();

    // Preferences and the other sections have resolved, but the profile above them
    // has not: nothing is painted where the profile form will appear.
    await waitFor(() => expect(api.getUserPreferences).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("common.loading");
    expect(screen.queryByText("settings.preferences.title")).not.toBeInTheDocument();

    resolveProfile({ id: "u1", username: "athlete", displayName: "Athlete" });
    expect(await screen.findByDisplayValue("Athlete")).toBeInTheDocument();
    expect(screen.getByText("settings.preferences.title")).toBeInTheDocument();
    // The panels at the end load on their own and may still say so.
    const pageStillLoads = screen
      .queryAllByText("common.loading")
      .some((status) => status.closest(".training-panel") === null);
    expect(pageStillLoads).toBe(false);
  });

  it("keeps an unsaved name when a new weight is recorded", async () => {
    renderSettings();
    const name = await screen.findByDisplayValue("Athlete");
    fireEvent.change(name, { target: { value: "Unsaved Name" } });
    const stored = await api.getCurrentUser();
    vi.mocked(api.getCurrentUser).mockResolvedValue({ ...stored, weight: 80 });
    await queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY });
    expect(await screen.findByDisplayValue("80")).toBeInTheDocument();
    expect(name).toHaveValue("Unsaved Name");
  });

  it("offers the set-once date of birth in the profile panel (US-24.1)", async () => {
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "Athlete",
      dateOfBirth: null,
    });
    renderSettings();

    const field = await screen.findByLabelText("settings.profile.dateOfBirth.label");
    expect(field).not.toHaveAttribute("readonly");
    expect(
      screen.getByRole("button", { name: "settings.profile.dateOfBirth.save" }),
    ).toBeInTheDocument();
  });

  it("shows a saved date of birth read-only", async () => {
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "Athlete",
      dateOfBirth: "1990-01-01",
    });
    renderSettings();

    const field = await screen.findByLabelText("settings.profile.dateOfBirth.label");
    expect(field).toHaveValue("1990-01-01");
    expect(field).toHaveAttribute("readonly");
  });

  it("shows the user's initials when no avatar exists", async () => {
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "Athlete Stone",
      avatarUrl: null,
    });

    renderSettings();

    const placeholder = await screen.findByTestId("avatar-placeholder");
    expect(placeholder).toHaveAttribute("aria-label", "Athlete Stone");
    expect(placeholder).toHaveAttribute("data-size", "lg");
    expect(placeholder).toHaveAttribute("data-format", "initials");
    expect(placeholder).toHaveAttribute("data-status", "unknown");
    expect(screen.getByText("AS")).toBeInTheDocument();
    expect(placeholder.querySelector("[data-slot='status-dot']")).not.toBeInTheDocument();
    expect(screen.getByLabelText("settings.profile.avatarSelect")).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp",
    );
  });

  it("falls back to username initials when display name is empty", async () => {
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "u1",
      username: "athlete",
      displayName: "",
      avatarUrl: null,
    });

    renderSettings();

    const placeholder = await screen.findByTestId("avatar-placeholder");
    expect(placeholder).toHaveAttribute("aria-label", "athlete");
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("uploads a selected avatar and refreshes the profile", async () => {
    renderSettings();

    const input = await screen.findByLabelText("settings.profile.avatarSelect");
    const file = new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    const upload = await screen.findByRole("button", { name: "settings.profile.avatarUpload" });
    fireEvent.click(upload);

    await waitFor(() => {
      expect(api.uploadAvatar).toHaveBeenCalledWith(file, expect.any(String));
    });
    await waitFor(() => {
      expect(api.getCurrentUser).toHaveBeenCalledTimes(2);
    });
  });

  it("uploads an avatar over plain HTTP, where crypto.randomUUID does not exist", async () => {
    vi.stubGlobal("crypto", {});
    try {
      renderSettings();
      const file = new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" });
      fireEvent.change(await screen.findByLabelText("settings.profile.avatarSelect"), {
        target: { files: [file] },
      });
      fireEvent.click(await screen.findByRole("button", { name: "settings.profile.avatarUpload" }));

      await waitFor(() => {
        expect(api.uploadAvatar).toHaveBeenCalledWith(
          file,
          expect.stringMatching(/^[\da-f-]{36}$/),
        );
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not upload a previously selected file after selecting an invalid replacement", async () => {
    renderSettings();
    const input = await screen.findByLabelText("settings.profile.avatarSelect");
    fireEvent.change(input, {
      target: { files: [new File(["valid"], "avatar.png", { type: "image/png" })] },
    });
    expect(
      await screen.findByRole("button", { name: "settings.profile.avatarUpload" }),
    ).toBeInTheDocument();

    fireEvent.change(input, {
      target: { files: [new File(["invalid"], "document.pdf", { type: "application/pdf" })] },
    });

    expect(
      screen.queryByRole("button", { name: "settings.profile.avatarUpload" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(statusMessages()).toContain("settings.profile.avatarInvalidType"));
    expect(api.uploadAvatar).not.toHaveBeenCalled();
  });

  it("does not upload a previously selected file after selecting an oversized replacement", async () => {
    renderSettings();
    const input = await screen.findByLabelText("settings.profile.avatarSelect");
    fireEvent.change(input, {
      target: { files: [new File(["valid"], "avatar.png", { type: "image/png" })] },
    });

    fireEvent.change(input, {
      target: {
        files: [
          new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.png", {
            type: "image/png",
          }),
        ],
      },
    });

    expect(
      screen.queryByRole("button", { name: "settings.profile.avatarUpload" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(statusMessages()).toContain("settings.profile.avatarTooLarge"));
    expect(api.uploadAvatar).not.toHaveBeenCalled();
  });

  it("persists profile changes through the canonical account API", async () => {
    renderSettings();
    const displayName = await screen.findByLabelText("settings.profile.displayName");
    fireEvent.change(displayName, { target: { value: "Updated" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    await waitFor(() => {
      // Only what changed: the fields left alone can't make this save fail.
      expect(api.updateProfile).toHaveBeenCalledWith({ displayName: "Updated" });
    });
    await waitFor(() => expect(statusMessages()).toContain("settings.profile.savedMessage"));
  });

  it("explains an invalid field instead of sending it (#349)", async () => {
    renderSettings();
    const alias = await screen.findByLabelText("settings.profile.alias");
    fireEvent.change(alias, { target: { value: "no spaces!" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("settings.profile.errors.alias");
    expect(api.updateProfile).not.toHaveBeenCalled();
  });

  it.each([
    [429, "E.ALIAS_CHANGE_RATE_LIMITED", "settings.profile.errors.aliasTooSoon"],
    [409, "E.PROFILE_UPDATE_FAILED", "settings.profile.errors.aliasUnavailable"],
    [500, "E.INTERNAL", "settings.profile.saveError"],
  ])("says why the server refused a profile (%i)", async (status, code, message) => {
    vi.mocked(api.updateProfile).mockRejectedValue(
      Object.assign(new Error(code), {
        isAxiosError: true,
        response: { status, data: { error: { code } } },
      }),
    );
    renderSettings();
    const alias = await screen.findByLabelText("settings.profile.alias");
    fireEvent.change(alias, { target: { value: "new-alias" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    // What was typed stays, to be corrected.
    expect(alias).toHaveValue("new-alias");
  });

  it("edits weight, fitness level and training frequency through the profile API", async () => {
    renderSettings();

    const weight = await screen.findByLabelText(/^settings\.profile\.bodyWeight/);
    const fitnessLevel = screen.getByLabelText("settings.profile.fitnessLevel");
    const trainingFrequency = screen.getByLabelText("settings.profile.trainingFrequency");

    expect(weight).toHaveValue(75);

    fireEvent.change(weight, { target: { value: "80.5" } });
    fireEvent.change(fitnessLevel, { target: { value: "advanced" } });
    fireEvent.change(trainingFrequency, { target: { value: "5_plus_per_week" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    await waitFor(() => {
      expect(api.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          weight: 80.5,
          weightUnit: "kg",
          fitnessLevel: "advanced",
          trainingFrequency: "5_plus_per_week",
        }),
      );
    });
  });

  it("shows the stored weight in pounds and saves kilograms", async () => {
    vi.mocked(api.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    renderSettings();

    const weight = await screen.findByLabelText(/^settings\.profile\.bodyWeight/);
    await waitFor(() => expect(weight).toHaveValue(165.3));
    fireEvent.change(weight, { target: { value: "170" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    await waitFor(() =>
      expect(api.updateProfile).toHaveBeenCalledWith({ weight: 77.11, weightUnit: "kg" }),
    );
  });

  it("takes stones and pounds in two fields and saves kilograms (ADR-087)", async () => {
    vi.mocked(api.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "st",
      loadUnit: "kg",
    });
    renderSettings();

    const stones = await screen.findByRole("spinbutton", { name: /bodyWeight.* st$/ });
    const pounds = screen.getByRole("spinbutton", { name: /bodyWeight.* lb$/ });
    await waitFor(() => expect(stones).toHaveValue(11));
    expect(pounds).toHaveValue(11.3);
    fireEvent.change(stones, { target: { value: "12" } });
    fireEvent.change(pounds, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.saveButton" }));

    await waitFor(() =>
      expect(api.updateProfile).toHaveBeenCalledWith({ weight: 76.2, weightUnit: "kg" }),
    );
  });

  it("starts both weight units from the measurement system, then keeps the choice (ADR-087)", async () => {
    renderSettings();
    const system = await screen.findByLabelText("settings.preferences.units");
    const bodyWeight = screen.getByLabelText("settings.preferences.bodyWeightUnit");
    const load = screen.getByLabelText("settings.preferences.loadUnit");

    fireEvent.change(system, { target: { value: "imperial" } });
    expect(bodyWeight).toHaveValue("lb");
    expect(load).toHaveValue("lb");

    fireEvent.change(bodyWeight, { target: { value: "st" } });
    fireEvent.change(load, { target: { value: "kg" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.preferences.saveButton" }));
    await waitFor(() =>
      expect(api.updateUserPreferences).toHaveBeenCalledWith({
        language: "en",
        measurementSystem: "imperial",
        bodyWeightUnit: "st",
        loadUnit: "kg",
      }),
    );
  });

  it("applies the saved language to the interface and updates the preferences cache", async () => {
    renderSettings();
    const language = await screen.findByLabelText("settings.preferences.language");
    fireEvent.change(language, { target: { value: "de" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.preferences.saveButton" }));

    await waitFor(() => {
      expect(api.updateUserPreferences).toHaveBeenCalledWith({
        language: "de",
        measurementSystem: "metric",
        bodyWeightUnit: "kg",
        loadUnit: "kg",
      });
      expect(loadLanguageTranslations).toHaveBeenCalledWith("de");
      expect(changeLanguage).toHaveBeenCalledWith("de");
    });
    expect(queryClient.getQueryData(["settings", "preferences"])).toEqual({
      language: "de",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
  });

  it("does not apply a language when saving preferences fails", async () => {
    vi.mocked(api.updateUserPreferences).mockRejectedValueOnce(new Error("Save failed"));
    renderSettings();
    const language = await screen.findByLabelText("settings.preferences.language");
    fireEvent.change(language, { target: { value: "de" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.preferences.saveButton" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("settings.preferences.saveError");
    expect(changeLanguage).not.toHaveBeenCalled();
  });

  it("persists Vibeform preferences through the canonical profile API", async () => {
    renderSettings();

    const bodyProfile = await screen.findByLabelText("settings.vibeform.bodyProfile");
    fireEvent.change(bodyProfile, { target: { value: "hip-dominant" } });
    fireEvent.click(screen.getByRole("switch", { name: "settings.vibeform.motion" }));
    fireEvent.click(screen.getByRole("switch", { name: "settings.vibeform.useBodyMeasurements" }));
    fireEvent.click(screen.getByRole("button", { name: "settings.vibeform.saveButton" }));

    await waitFor(() => {
      expect(vibeApi.updateMyVibeformPreferences).toHaveBeenCalledWith({
        templateCode: "flow",
        bodyProfile: "hip-dominant",
        motionEnabled: false,
        useBodyMeasurements: true,
      });
    });
  });

  it("opens the consent to daily tracking from the Privacy section (US-25.5-AC03)", async () => {
    renderSettings();
    const privacy = (await screen.findByText("settings.privacy.title")).closest<HTMLElement>(
      ".training-panel",
    )!;
    expect(trackingApi.getTrackingConsent).not.toHaveBeenCalled();
    fireEvent.click(within(privacy).getByRole("button", { name: "trackingConsent.manage" }));
    const dialog = await screen.findByRole("dialog", { name: "trackingConsent.title" });
    expect(
      await within(dialog).findByRole("button", { name: "trackingConsent.withdraw" }),
    ).toBeInTheDocument();
  });

  it("persists privacy toggles through the canonical privacy API", async () => {
    renderSettings();
    const followers = await screen.findByRole("switch", {
      name: "settings.privacy.allowFollowers",
    });
    fireEvent.click(followers);
    fireEvent.click(screen.getByRole("switch", { name: "settings.privacy.showOnLeaderboard" }));
    fireEvent.click(screen.getByRole("button", { name: "settings.privacy.saveButton" }));

    await waitFor(() => {
      expect(api.updatePrivacySettings).toHaveBeenCalledWith(
        expect.objectContaining({ allowFollowers: false, showOnLeaderboard: true }),
      );
    });
  });

  it("says beside the section's own button whether it was saved (#349)", async () => {
    let answer: () => void = () => undefined;
    vi.mocked(api.updatePrivacySettings).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({} as Awaited<ReturnType<typeof api.updatePrivacySettings>>);
        }),
    );
    renderSettings();
    const save = await screen.findByRole("button", { name: "settings.privacy.saveButton" });
    const section = within(save.closest<HTMLElement>(".training-panel")!);

    fireEvent.click(save);
    // Nothing claims success before the server has answered.
    await waitFor(() => expect(api.updatePrivacySettings).toHaveBeenCalled());
    expect(screen.queryByText("settings.privacy.savedMessage")).not.toBeInTheDocument();
    answer();
    expect(await section.findByText("settings.privacy.savedMessage")).toHaveAttribute(
      "role",
      "status",
    );

    vi.mocked(api.updatePrivacySettings).mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(save);
    expect(await section.findByRole("alert")).toHaveTextContent("settings.privacy.saveError");
    expect(section.queryByText("settings.privacy.savedMessage")).not.toBeInTheDocument();
  });
});

export {};
