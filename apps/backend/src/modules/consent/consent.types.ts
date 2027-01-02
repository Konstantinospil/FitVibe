/**
 * Consent module types
 */

import type { CookieDialogTexts } from "../legal/legal.types.js";

export interface CookieConsent {
  id: string;
  clientKey: string;
  consentVersion: string;
  legalVersionId: string | null;
  essentialCookies: boolean;
  preferencesCookies: boolean;
  analyticsCookies: boolean;
  marketingCookies: boolean;
  consentGivenAt: string;
  lastUpdatedAt: string;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CookieConsentRow {
  id: string;
  user_id: string | null;
  client_key: string;
  consent_version: string;
  legal_version_id: string | null;
  source: string;
  essential_cookies: boolean;
  preferences_cookies: boolean;
  analytics_cookies: boolean;
  marketing_cookies: boolean;
  consent_given_at: string;
  user_agent: string | null;
  created_at: string;
}

export type CookieConsentSource = "banner" | "policy" | "settings";

export interface CreateCookieConsentInput {
  source?: CookieConsentSource;
  consentVersion: string;
  legalVersionId: string;
  essentialCookies: boolean;
  preferencesCookies: boolean;
  analyticsCookies: boolean;
  marketingCookies: boolean;
  userAgent?: string | null;
}

export interface UpdateCookieConsentInput {
  source?: CookieConsentSource;
  consentVersion?: string;
  legalVersionId?: string;
  essentialCookies?: boolean;
  preferencesCookies?: boolean;
  analyticsCookies?: boolean;
  marketingCookies?: boolean;
  userAgent?: string | null;
}

/** What the app needs to ask for a choice, and the choice of this browser. */
export interface CookieStatusResponse extends CookieConsentResponse {
  dialog: CookieDialogTexts;
}

export interface CookieConsentResponse {
  hasConsent: boolean;
  consent?: {
    essential: boolean;
    preferences: boolean;
    analytics: boolean;
    marketing: boolean;
    version: string;
    updatedAt: string;
  };
}
