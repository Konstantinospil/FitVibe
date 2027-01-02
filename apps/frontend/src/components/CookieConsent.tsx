import { useEffect, useId, useRef, useState } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { Button, IconButton, Switch } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import {
  shouldShowCookieBanner,
  useCookieConsent,
  type CookieConsentSource,
  type CookieConsentState,
} from "../hooks/useCookieConsent";

function choiceRecordedInThisBrowser(): boolean {
  try {
    return !shouldShowCookieBanner();
  } catch {
    // Storage can be unavailable (privacy modes); fall back to prompting.
    return false;
  }
}
import "./CookieConsent.css";

export const REJECT_COOKIES: CookieConsentState = {
  essential: true,
  preferences: false,
  analytics: false,
  marketing: false,
};

export const ACCEPT_COOKIES: CookieConsentState = {
  essential: true,
  preferences: true,
  analytics: true,
  marketing: true,
};

const categories = ["essential", "preferences", "analytics", "marketing"] as const;
const LEGAL_ROUTES = new Set(["/terms", "/privacy", "/cookie"]);

export function CookiePreferences({
  initial = false,
  source = "settings",
}: {
  initial?: boolean;
  source?: CookieConsentSource;
}) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const { consentStatus, dialog, isLoading, statusUnavailable, savePreferences } = useCookieConsent(
    i18n.language,
  );
  const [draft, setDraft] = useState<CookieConsentState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const hasConsent = Boolean(consentStatus?.hasConsent);
  const current = consentStatus?.consent;

  const selected = draft ?? {
    essential: true,
    preferences: current?.preferences ?? false,
    analytics: current?.analytics ?? false,
    marketing: current?.marketing ?? false,
  };
  // When the server answer is unavailable (e.g. rate-limited), do not re-prompt
  // someone who already recorded a choice in this browser. This only hides the
  // prompt: optional integrations still start solely on confirmed consent.
  // First-time visitors are still prompted on errors (issue 634), if the published
  // texts are there; nobody can agree to a text that is missing.
  const hidden =
    isLoading ||
    (initial && (!dialog || hasConsent || (statusUnavailable && choiceRecordedInThisBrowser())));

  useEffect(() => {
    if (initial && !hidden) {
      dialogRef.current?.focus();
    }
  }, [initial, hidden]);

  const persist = async (choice: CookieConsentState) => {
    setSaving(true);
    setError(false);
    try {
      await savePreferences(choice, initial ? "banner" : source);
      setDraft(null);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  if (hidden) {
    return null;
  }
  if (!dialog) {
    return <p role="alert">{t("common.error")}</p>;
  }

  return (
    <div className={initial ? "cookie-consent-backdrop" : "cookie-preferences-inline"}>
      <section
        ref={dialogRef}
        tabIndex={initial ? -1 : undefined}
        className="cookie-consent-dialog"
        role={initial ? "dialog" : "region"}
        aria-modal={initial ? true : undefined}
        aria-labelledby={titleId}
      >
        <div className="cookie-consent-heading">
          <h2 id={titleId}>{dialog.title}</h2>
          {initial ? (
            <IconButton
              label={dialog.actions.closeReject}
              icon={<X aria-hidden="true" />}
              disabled={saving}
              onClick={() => void persist(REJECT_COOKIES)}
            />
          ) : null}
        </div>
        <p>{dialog.intro}</p>
        <div className="cookie-consent-categories">
          {categories.map((key) => (
            <div key={key} className="cookie-consent-row">
              <div>
                <h3>{dialog.categories[key].label}</h3>
                <p>{dialog.categories[key].description}</p>
              </div>
              <Switch
                aria-label={dialog.categories[key].label}
                checked={selected[key]}
                disabled={saving || key === "essential"}
                onChange={(event) => setDraft({ ...selected, [key]: event.target.checked })}
              />
            </div>
          ))}
        </div>
        {error ? <p role="alert">{t("cookie.actions.saveError")}</p> : null}
        <div className="cookie-consent-actions">
          <Button disabled={saving} onClick={() => void persist(REJECT_COOKIES)}>
            {dialog.actions.rejectAll}
          </Button>
          <Button disabled={saving} onClick={() => void persist(ACCEPT_COOKIES)}>
            {dialog.actions.acceptAll}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => void persist(selected)}>
            {dialog.actions.savePreferences}
          </Button>
        </div>
        <a href="/cookie" target="_blank" rel="noopener noreferrer">
          {t("cookie.policy.link")}
        </a>
      </section>
    </div>
  );
}

function RoutedCookieConsent() {
  const { pathname } = useLocation();
  return LEGAL_ROUTES.has(pathname) ? null : <CookiePreferences initial />;
}

export default function CookieConsent() {
  const isRouted = useInRouterContext();
  return isRouted ? <RoutedCookieConsent /> : null;
}
