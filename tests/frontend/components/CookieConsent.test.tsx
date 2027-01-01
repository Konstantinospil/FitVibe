import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CookieConsent, {
  CookiePreferences,
  REJECT_COOKIES,
  ACCEPT_COOKIES,
} from "../../../apps/frontend/src/components/CookieConsent";
import { cookieDialog } from "../helpers/cookieDialog";
import { useCookieConsent } from "../../../apps/frontend/src/hooks/useCookieConsent";

vi.mock("../../../apps/frontend/src/hooks/useCookieConsent", () => ({ useCookieConsent: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "de" } }),
}));
const save = vi.fn();
const consent = vi.mocked(useCookieConsent);

function mount(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue(undefined);
  consent.mockReturnValue({
    dialog: cookieDialog,
    consentStatus: { hasConsent: false },
    isLoading: false,
    statusUnavailable: false,
    error: null,
    savePreferences: save,
    refreshStatus: vi.fn(),
  });
});

describe("Cookie consent preferences", () => {
  it("does not mount an initial consent popup outside a router", () => {
    render(<CookieConsent />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("hides inline preferences until consent status has loaded", () => {
    consent.mockReturnValue({
      dialog: cookieDialog,
      consentStatus: null,
      isLoading: true,
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    mount(<CookiePreferences />);
    expect(screen.queryByRole("region", { name: "cookie.title" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("asks for the published texts in the language of the app", () => {
    mount(<CookieConsent />);
    expect(consent).toHaveBeenCalledWith("de");
    expect(screen.getByRole("dialog", { name: cookieDialog.title })).toHaveTextContent(
      cookieDialog.categories.marketing.description,
    );
  });

  it("locks all switches and actions during an in-flight save", async () => {
    let completeSave: () => void = () => undefined;
    save.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          completeSave = resolve;
        }),
    );
    mount(<CookiePreferences />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.acceptAll" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "cookie.actions.acceptAll" })).toBeDisabled(),
    );
    for (const toggle of screen.getAllByRole("switch")) {
      expect(toggle).toBeDisabled();
    }
    completeSave();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "cookie.actions.acceptAll" })).toBeEnabled(),
    );
  });

  it.each(["preferences", "analytics", "marketing"] as const)(
    "allows editing %s without changing other consent categories",
    async (category) => {
      mount(<CookiePreferences source="settings" />);
      fireEvent.click(screen.getByRole("switch", { name: `cookie.categories.${category}.label` }));
      fireEvent.click(screen.getByRole("button", { name: "cookie.actions.savePreferences" }));
      await waitFor(() =>
        expect(save).toHaveBeenCalledWith(
          {
            essential: true,
            preferences: category === "preferences",
            analytics: category === "analytics",
            marketing: category === "marketing",
          },
          "settings",
        ),
      );
    },
  );

  it("does not display an initial dialog once saved consent arrives", () => {
    const view = mount(<CookieConsent />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    consent.mockReturnValue({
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
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    view.rerender(
      <MemoryRouter>
        <CookieConsent />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows four global switches with essential enabled and locked", () => {
    mount(<CookieConsent />);
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(4);
    expect(switches[0]).toBeChecked();
    expect(switches[0]).toBeDisabled();
    for (const optional of switches.slice(1)) expect(optional).not.toBeChecked();
  });

  it("X persists the exact reject-all selection", async () => {
    mount(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.closeReject" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(REJECT_COOKIES, "banner"));
  });

  it("accept-all and reject-all persist immediately", async () => {
    mount(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.acceptAll" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(ACCEPT_COOKIES, "banner"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "cookie.actions.rejectAll" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.rejectAll" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(REJECT_COOKIES, "banner"));
  });

  it("persists independently selected optional categories", async () => {
    mount(<CookieConsent />);
    fireEvent.click(screen.getByRole("switch", { name: "cookie.categories.analytics.label" }));
    fireEvent.click(screen.getByRole("switch", { name: "cookie.categories.preferences.label" }));
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.savePreferences" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        {
          essential: true,
          preferences: true,
          analytics: true,
          marketing: false,
        },
        "banner",
      ),
    );
  });

  it("keeps consent interface accessible when persistence fails", async () => {
    save.mockRejectedValue(new Error("backend unavailable"));
    mount(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.closeReject" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("cookie.actions.saveError");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("initial popup is absent when a valid choice was already recorded", () => {
    consent.mockReturnValue({
      dialog: cookieDialog,
      consentStatus: {
        hasConsent: true,
        consent: {
          essential: true,
          preferences: false,
          analytics: false,
          marketing: false,
          version: "v1",
          updatedAt: "2026-10-18",
        },
      },
      isLoading: false,
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    mount(<CookieConsent />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("settings preferences reflect existing saved category choices", () => {
    consent.mockReturnValue({
      dialog: cookieDialog,
      consentStatus: {
        hasConsent: true,
        consent: {
          essential: true,
          preferences: true,
          analytics: false,
          marketing: true,
          version: "v1",
          updatedAt: "2026-10-18",
        },
      },
      isLoading: false,
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    mount(<CookiePreferences />);
    const values = screen.getAllByRole("switch");
    expect(values.map((v) => (v as HTMLInputElement).checked)).toEqual([true, true, false, true]);
  });

  it("does not render controls while consent status is loading", () => {
    consent.mockReturnValue({
      dialog: cookieDialog,
      consentStatus: null,
      isLoading: true,
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    mount(<CookieConsent />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it.each(["/terms", "/privacy", "/cookie"])(
    "does not obstruct the legal document at %s",
    (route) => {
      render(
        <MemoryRouter initialEntries={[route]}>
          <CookieConsent />
        </MemoryRouter>,
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it("preserves saved decisions when reopening preferences", () => {
    consent.mockReturnValue({
      dialog: cookieDialog,
      consentStatus: {
        hasConsent: true,
        consent: {
          essential: true,
          preferences: false,
          analytics: true,
          marketing: false,
          version: "v1",
          updatedAt: "2026-10-18",
        },
      },
      isLoading: false,
      statusUnavailable: false,
      error: null,
      savePreferences: save,
      refreshStatus: vi.fn(),
    });
    mount(<CookiePreferences />);
    const toggles = screen.getAllByRole("switch");
    expect(toggles.map((toggle) => (toggle as HTMLInputElement).checked)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(
      screen.queryByRole("button", { name: "cookie.actions.closeReject" }),
    ).not.toBeInTheDocument();
  });

  it("records settings as the source of an updated category selection", async () => {
    mount(<CookiePreferences />);
    fireEvent.click(screen.getByRole("switch", { name: "cookie.categories.marketing.label" }));
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.savePreferences" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        { essential: true, preferences: false, analytics: false, marketing: true },
        "settings",
      ),
    );
  });

  it("records policy-page rejection separately from first-visit rejection", async () => {
    mount(<CookiePreferences source="policy" />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.rejectAll" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(REJECT_COOKIES, "policy"));
  });

  it("shows an error after a failed save and allows the user to retry", async () => {
    save.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    mount(<CookiePreferences />);
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.savePreferences" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("cookie.actions.saveError");
    fireEvent.click(screen.getByRole("button", { name: "cookie.actions.savePreferences" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("uses the same shared switch for each category", () => {
    mount(<CookiePreferences />);
    expect(document.querySelectorAll('[data-component="switch"]')).toHaveLength(4);
    expect(
      screen.getByRole("switch", { name: "cookie.categories.essential.label" }),
    ).toBeDisabled();
  });
});
