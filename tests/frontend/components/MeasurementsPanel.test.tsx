import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeasurementsPanel } from "../../src/components/profile/MeasurementsPanel";
import * as accountApi from "../../src/services/accountApi";
import * as api from "../../src/services/api";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${Object.values(options).join(",")}` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  listMeasurementAttributes: vi.fn(),
  listEnabledMeasurementAttributes: vi.fn(),
  listMeasurementValues: vi.fn(),
  addMeasurementValue: vi.fn(),
  updateMeasurementVisibility: vi.fn(),
}));
vi.mock("../../src/services/accountApi", async () => ({
  ...(await vi.importActual("../../src/services/accountApi")),
  getUserPreferences: vi.fn(),
}));

const attribute = (
  overrides: Partial<api.MeasurementAttribute> = {},
): api.MeasurementAttribute => ({
  id: "waist",
  key: "waist_circumference_cm",
  normalizedKey: "waist circumference",
  label: "Waist",
  description: null,
  unitType: "length",
  granularity: "cm",
  minValue: 40,
  maxValue: 160,
  isDefault: true,
  derivedFromAId: null,
  derivedFromBId: null,
  derivedOperator: null,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  latestValue: { attributeId: "waist", valueNumber: 82, measuredAt: "2026-12-01T12:00:00Z" },
  isVisible: true,
  ...overrides,
});

const METRIC: accountApi.UserPreferences = {
  language: "en",
  measurementSystem: "metric",
  bodyWeightUnit: "kg",
  loadUnit: "kg",
};

describe("MeasurementsPanel", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = createTestQueryClient();
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue(METRIC);
    vi.mocked(api.listEnabledMeasurementAttributes).mockResolvedValue([
      attribute(),
      attribute({ id: "hip", label: "Hip", latestValue: null }),
      attribute({ id: "ratio", label: "Waist to hip", derivedOperator: "ratio" }),
    ]);
    vi.mocked(api.listMeasurementValues).mockResolvedValue([]);
    vi.mocked(api.addMeasurementValue).mockResolvedValue({
      attributeId: "waist",
      valueNumber: 80,
      measuredAt: "2026-12-23T12:00:00Z",
    });
    render(
      <QueryClientProvider client={client}>
        <MeasurementsPanel />
      </QueryClientProvider>,
    );
  });

  afterEach(async () => {
    await cleanupQueryClient(client);
    vi.clearAllMocks();
  });

  it("shows latest values, says when there is none, and keeps derived ones read-only", async () => {
    expect(await screen.findAllByText(/measurements\.entry:82 cm/)).toHaveLength(2);
    expect(screen.getByText("measurements.noValue")).toBeInTheDocument();
    expect(screen.getByText("measurements.calculated")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /measurements\.addFor/ })).toHaveLength(2);
  });

  it("refuses a value out of range and records a valid one", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "measurements.addFor:Waist" }));
    const dialog = await screen.findByRole("dialog");
    const value = within(dialog).getByLabelText("measurements.value:cm");
    const save = within(dialog).getByRole("button", { name: "measurements.save" });

    fireEvent.change(value, { target: { value: "5" } });
    fireEvent.click(save);
    expect(within(dialog).getByText(/measurements\.invalid/)).toBeInTheDocument();
    expect(api.addMeasurementValue).not.toHaveBeenCalled();

    fireEvent.change(value, { target: { value: "80" } });
    fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.addMeasurementValue).toHaveBeenCalledWith("bio", "waist", {
      valueNumber: 80,
      measuredAt: undefined,
    });
  });

  it("shows and takes inches for an imperial athlete and stores centimetres (ADR-084)", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      ...METRIC,
      measurementSystem: "imperial",
    });
    await client.invalidateQueries({ queryKey: ["settings", "preferences"] });
    expect(await screen.findAllByText(/measurements\.entry:32\.28 in/)).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "measurements.addFor:Waist" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("measurements.range:15.75 in,62.99 in")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("measurements.value:in"), {
      target: { value: "32" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "measurements.save" }));
    await waitFor(() =>
      expect(api.addMeasurementValue).toHaveBeenCalledWith("bio", "waist", {
        valueNumber: 81.28,
        measuredAt: undefined,
      }),
    );
  });

  it("finds a hidden measurement and shows it", async () => {
    vi.mocked(api.listMeasurementAttributes).mockResolvedValue([
      attribute(),
      attribute({ id: "calf", label: "Calf", isVisible: false }),
    ]);
    vi.mocked(api.updateMeasurementVisibility).mockResolvedValue(undefined);
    fireEvent.click(await screen.findByRole("button", { name: "measurements.choose" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("switch", { name: "Calf (cm)" });

    fireEvent.change(within(dialog).getByLabelText("measurements.search"), {
      target: { value: "cal" },
    });
    expect(within(dialog).getAllByRole("switch")).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("switch", { name: "Calf (cm)" }));

    await waitFor(() =>
      expect(api.updateMeasurementVisibility).toHaveBeenCalledWith("bio", "calf", true),
    );
  });
});
