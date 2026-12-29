import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataExportButton } from "../../src/components/profile/DataExportButton";
import { exportUserData } from "../../src/services/accountApi";
import { downloadBlob } from "../../src/utils/downloadBlob";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../src/utils/downloadBlob");
vi.mock("../../src/services/accountApi", () => ({ exportUserData: vi.fn() }));

const failure = (status: number) =>
  Object.assign(new Error("failed"), { isAxiosError: true, response: { status } });

describe("DataExportButton (US-6.1-AC03)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });
  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const click = () => {
    render(
      <QueryClientProvider client={queryClient}>
        <DataExportButton />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "settings.dataExport.download" }));
  };

  it("saves the file", async () => {
    const file = new Blob(["zip"]);
    vi.mocked(exportUserData).mockResolvedValue(file);
    click();
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(file, "fitvibe_user_export.zip"));
  });

  it.each([
    [429, "settings.dataExport.tooMany"],
    [500, "settings.dataExport.error"],
  ])("says what went wrong (%i)", async (status, message) => {
    vi.mocked(exportUserData).mockRejectedValue(failure(status));
    click();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
