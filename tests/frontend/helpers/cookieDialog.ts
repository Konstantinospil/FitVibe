import type { CookieDialogTexts } from "../../../apps/frontend/src/hooks/useCookieConsent";

const category = (key: string) => ({
  label: `cookie.categories.${key}.label`,
  description: `cookie.categories.${key}.description`,
});

/** The published texts of the cookie dialog; each says which one it is. */
export const cookieDialog: CookieDialogTexts = {
  title: "cookie.title",
  intro: "cookie.intro",
  categories: {
    essential: category("essential"),
    preferences: category("preferences"),
    analytics: category("analytics"),
    marketing: category("marketing"),
  },
  actions: {
    acceptAll: "cookie.actions.acceptAll",
    rejectAll: "cookie.actions.rejectAll",
    savePreferences: "cookie.actions.savePreferences",
    closeReject: "cookie.actions.closeReject",
  },
};
