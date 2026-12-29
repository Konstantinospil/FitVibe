import type React from "react";
import { useId, useState, useMemo } from "react";
import { useUiText } from "../i18n/ui";
import { useNavigate } from "react-router-dom";
import {
  Button,
  CodeField,
  InputControl,
  SECOND_FACTOR_CODE_MAX_LENGTH,
  TextLink,
  isSecondFactorCode,
  toSecondFactorCode,
} from "@fitvibe/ui";
import { isBackofficeRole, useAuthStore } from "../store/auth.store";
import { useThemeStore } from "../store/theme.store";
import { useThemeColors } from "../hooks/useThemeColors";
import ThemeToggle from "../components/ThemeToggle";
import { authApi, type SignedInUser } from "../services/api";
// The FitVibe mark, the same files the athlete app serves (apps/frontend/public).
import brandMarkLight from "../assets/fitvibe-mark-light.svg";
import brandMarkDark from "../assets/fitvibe-mark-dark.svg";

interface ApiRefusal {
  code?: string;
  message?: string;
}

const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  /** Set once the password was accepted for an account with two-factor sign-in. */
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const emailId = useId();
  const passwordId = useId();
  const navigate = useNavigate();
  const signIn = useAuthStore((state) => state.signIn);
  const theme = useThemeStore((state) => state.theme);
  const colors = useThemeColors();
  const t = useUiText();

  const logo = useMemo<string>(() => {
    return theme === "dark" ? brandMarkDark : brandMarkLight;
  }, [theme]);

  const admit = (user: SignedInUser) => {
    if (!isBackofficeRole(user.role)) {
      setError(t("login.accessDenied"));
      return;
    }
    signIn({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      role: user.role,
    });
    void navigate("/");
  };

  const startAgain = () => {
    setPendingSessionId(null);
    setPassword("");
    setCode("");
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (pendingSessionId) {
        admit((await authApi.verifySecondFactor(pendingSessionId, code)).user);
        return;
      }
      const response = await authApi.login(email, password);
      if (response.requires2FA) {
        setPendingSessionId(response.pendingSessionId);
      } else {
        admit(response.user);
      }
    } catch (err: unknown) {
      const refusal = (err as { response?: { data?: { error?: ApiRefusal } } }).response?.data
        ?.error;
      if (refusal?.code === "TERMS_VERSION_OUTDATED") {
        setError(t("login.termsOutdated"));
      } else if (refusal?.code === "AUTH_VERIFICATION_FAILED") {
        setError(t("login.codeRefused"));
      } else {
        setError(refusal?.message || t("login.failed"));
      }
    } finally {
      setLoading(false);
    }
  };

  const submitLabel = pendingSessionId
    ? t(loading ? "login.verifying" : "login.verify")
    : t(loading ? "login.loggingIn" : "login.submit");
  const blocked = loading || (pendingSessionId !== null && !isSecondFactorCode(code));

  return (
    <main
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "100vh",
        background: colors.bg,
      }}
    >
      <div style={{ position: "absolute", top: "var(--space-lg)", right: "var(--space-lg)" }}>
        <ThemeToggle />
      </div>
      <div
        style={{
          width: "100%",
          maxWidth: "var(--admin-field-width-lg)",
          padding: "var(--space-xl)",
          background: colors.surface,
          borderRadius: "var(--radius-sm)",
          border: `var(--control-border-width) solid ${colors.border}`,
        }}
      >
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "var(--space-xl)" }}>
          <img src={logo} alt={t("common.logoAlt")} width={96} height={96} loading="eager" />
        </div>
        <h1
          style={{
            color: colors.text,
            marginBottom: "var(--space-lg)",
            fontSize: "var(--type-section-title-size)",
            textAlign: "center",
          }}
        >
          {t("login.title")}
        </h1>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
        >
          {pendingSessionId ? (
            <div style={{ marginBottom: "var(--space-lg)" }}>
              <p style={{ marginBottom: "var(--space-md)" }}>{t("login.codeIntro")}</p>
              <CodeField
                label={t("login.code")}
                helperText={t("login.codeHint")}
                error={error || undefined}
                name="code"
                required
                value={code}
                onChange={(e) => setCode(toSecondFactorCode(e.target.value))}
                autoComplete="one-time-code"
                maxLength={SECOND_FACTOR_CODE_MAX_LENGTH}
                disabled={loading}
                autoFocus
              />
            </div>
          ) : (
            <>
              <div style={{ marginBottom: "var(--space-md)" }}>
                <label htmlFor={emailId} className="admin-form-label">
                  {t("login.email")}
                </label>
                <InputControl
                  id={emailId}
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div style={{ marginBottom: "var(--space-lg)" }}>
                <label htmlFor={passwordId} className="admin-form-label">
                  {t("login.password")}
                </label>
                <InputControl
                  id={passwordId}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </>
          )}
          {error && !pendingSessionId && (
            <div
              role="alert"
              style={{
                color: colors.error,
                marginBottom: "var(--space-md)",
                fontSize: "var(--type-supporting-size)",
              }}
            >
              {error}
            </div>
          )}
          <Button
            type="submit"
            disabled={blocked}
            style={{
              width: "100%",
              padding: "var(--space-sm)",
              background: blocked ? colors.border : colors.accent,
              color: "var(--color-primary-on)",
              border: "none",
              borderRadius: "var(--radius-sm)",
              fontSize: "var(--type-body-size)",
              cursor: blocked ? "not-allowed" : "pointer",
            }}
          >
            {submitLabel}
          </Button>
          {pendingSessionId && (
            <div style={{ marginTop: "var(--space-md)", textAlign: "center" }}>
              <TextLink as="button" type="button" onClick={startAgain}>
                {t("login.startAgain")}
              </TextLink>
            </div>
          )}
        </form>
      </div>
    </main>
  );
};

export default Login;
