import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateOfBirthSetting } from "../../../../apps/frontend/src/components/profile/DateOfBirthSetting";
import { CURRENT_USER_QUERY_KEY } from "../../../../apps/frontend/src/lib/auth/useCurrentUserId";
import {
  dateOfBirthBounds,
  dateYearsAgo,
} from "../../../../apps/frontend/src/lib/account/dateOfBirth";
import * as api from "../../../../apps/frontend/src/services/api";
import { cleanupQueryClient, createTestQueryClient } from "../../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../../../apps/frontend/src/services/api", async () => {
  const actual = await vi.importActual("../../../../apps/frontend/src/services/api");
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    getRegistrationOptions: vi.fn(),
    setDateOfBirth: vi.fn(),
  };
});

const MINIMUM_AGE = 16;
const SAVED_DATE = "1990-01-01";
const profile = (dateOfBirth: string | null): api.UserProfile => ({
  id: "u1",
  username: "athlete",
  displayName: "Athlete",
  dateOfBirth,
});

/** An API failure as axios rejects it; `apiErrorCode` reads `isAxiosError`. */
function apiError(status: number, code: string): Error {
  return Object.assign(new Error("Request failed"), {
    isAxiosError: true,
    response: { status, data: { error: { code } } },
  });
}

/** Reads the profile like Settings does, so a save shows without a reload. */
const SettingsHarness: React.FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const query = useQuery({ queryKey: CURRENT_USER_QUERY_KEY, queryFn: api.getCurrentUser });
  if (!query.data) {
    return null;
  }
  return <DateOfBirthSetting dateOfBirth={query.data.dateOfBirth} onSaved={onSaved} />;
};

describe("DateOfBirthSetting (US-24.1-AC01)", () => {
  let queryClient: QueryClient;
  const onSaved = vi.fn();

  function renderHarness() {
    return render(
      <QueryClientProvider client={queryClient}>
        <SettingsHarness onSaved={onSaved} />
      </QueryClientProvider>,
    );
  }

  async function dateField(): Promise<HTMLElement> {
    return screen.findByLabelText("settings.profile.dateOfBirth.label");
  }

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.mocked(api.getCurrentUser).mockResolvedValue(profile(null));
    vi.mocked(api.getRegistrationOptions).mockResolvedValue({
      genders: [],
      fitnessLevels: [],
      weight: { minKg: 20, maxKg: 400 },
      ages: { minimumYears: MINIMUM_AGE, adultYears: 18 },
    });
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await cleanupQueryClient(queryClient);
  });

  it("shows a saved date read-only, without a save action", async () => {
    vi.mocked(api.getCurrentUser).mockResolvedValue(profile(SAVED_DATE));
    renderHarness();

    const field = await dateField();
    expect(field).toHaveValue(SAVED_DATE);
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveAccessibleDescription("settings.profile.dateOfBirth.locked");
    expect(
      screen.queryByRole("button", { name: "settings.profile.dateOfBirth.save" }),
    ).not.toBeInTheDocument();
  });

  it("offers an editable field limited to the account ages when there is none", async () => {
    renderHarness();

    const field = await dateField();
    expect(field).not.toHaveAttribute("readonly");
    await waitFor(() => expect(field).toHaveAttribute("max", dateOfBirthBounds(MINIMUM_AGE).max));
    expect(field).toHaveAttribute("min", dateOfBirthBounds(MINIMUM_AGE).min);
    expect(field).toHaveAccessibleDescription("settings.profile.dateOfBirth.help");
  });

  it.each([
    ["an empty date", ""],
    ["a date too recent for the minimum age", dateYearsAgo(MINIMUM_AGE - 1)],
  ])("explains %s on the field and sends nothing", async (_label, value) => {
    renderHarness();
    const field = await dateField();
    await waitFor(() => expect(field).toHaveAttribute("max", dateOfBirthBounds(MINIMUM_AGE).max));

    fireEvent.change(field, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.dateOfBirth.save" }));

    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(
      "settings.profile.dateOfBirth.invalid settings.profile.dateOfBirth.help",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("settings.profile.dateOfBirth.invalid");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.setDateOfBirth).not.toHaveBeenCalled();
  });

  it("asks for confirmation, saves, and shows the date read-only without a reload", async () => {
    vi.mocked(api.setDateOfBirth).mockResolvedValue(profile(SAVED_DATE));
    renderHarness();
    fireEvent.change(await dateField(), { target: { value: SAVED_DATE } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.dateOfBirth.save" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("settings.profile.dateOfBirth.confirmMessage")).toBeVisible();
    vi.mocked(api.getCurrentUser).mockResolvedValue(profile(SAVED_DATE));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "settings.profile.dateOfBirth.confirm" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.setDateOfBirth).toHaveBeenCalledWith(SAVED_DATE);
    expect(onSaved).toHaveBeenCalledTimes(1);
    const field = await dateField();
    expect(field).toHaveValue(SAVED_DATE);
    expect(field).toHaveAttribute("readonly");
  });

  it("cancelling the confirmation sends nothing", async () => {
    renderHarness();
    fireEvent.change(await dateField(), { target: { value: SAVED_DATE } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.dateOfBirth.save" }));

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "common.cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.setDateOfBirth).not.toHaveBeenCalled();
  });

  it.each([
    ["one is already set", apiError(409, "E.USER.DATE_OF_BIRTH_ALREADY_SET"), "alreadySet"],
    ["the server refuses the date", apiError(422, "E.VALIDATION_ERROR"), "invalid"],
    ["the request fails", apiError(500, "E.INTERNAL"), "saveError"],
  ])("shows the server's answer when %s and keeps the dialog open", async (_l, error, key) => {
    vi.mocked(api.setDateOfBirth).mockRejectedValue(error);
    renderHarness();
    fireEvent.change(await dateField(), { target: { value: SAVED_DATE } });
    fireEvent.click(screen.getByRole("button", { name: "settings.profile.dateOfBirth.save" }));

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "settings.profile.dateOfBirth.confirm" }),
    );

    expect(await within(dialog).findByText(`settings.profile.dateOfBirth.${key}`)).toBeVisible();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
