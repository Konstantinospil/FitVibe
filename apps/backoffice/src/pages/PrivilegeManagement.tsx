import type React from "react";
import { useEffect, useState } from "react";
import { useUiText } from "../i18n/ui";
import { InputControl, TextareaControl } from "@fitvibe/ui";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";
import { superadminApi, usersApi, type PrivilegedAdmin } from "../services/api";
import { useAuthStore } from "../store/auth.store";

type Role = PrivilegedAdmin["role"] | "athlete";
type Account = Omit<PrivilegedAdmin, "role" | "totpVerified"> & { role: Role };

/** What the button of an account changes its role to. */
const NEXT_ROLE: Record<Role, Role> = {
  admin: "superadmin",
  superadmin: "admin",
  legal_officer: "athlete",
  athlete: "legal_officer",
};
const isPromotion = (role: Role) => role === "admin" || role === "athlete";

const PrivilegeManagementPage: React.FC = () => {
  const currentUser = useAuthStore((state) => state.user);
  const t = useUiText();
  const [users, setUsers] = useState<PrivilegedAdmin[]>([]);
  const [password, setPassword] = useState("");
  const [sudoUntil, setSudoUntil] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [selected, setSelected] = useState<Account | null>(null);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Account[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = async () => {
    setUsers(await superadminApi.listAdmins());
  };

  useEffect(() => {
    void refresh();
  }, []);

  if (currentUser?.role !== "superadmin") {
    return <p>{t("privileges.required")}</p>;
  }

  const activateSudo = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const result = await superadminApi.sudo(password);
      setSudoUntil(result.expiresAt);
      setPassword("");
      setMessage(t("privileges.sudoActive"));
    } catch {
      setMessage(t("privileges.sudoFailed"));
    } finally {
      setLoading(false);
    }
  };

  const commitRoleChange = async () => {
    if (!selected) {
      return;
    }
    const nextRole = NEXT_ROLE[selected.role];
    setLoading(true);
    setMessage(null);
    try {
      await superadminApi.changeRole(selected.id, nextRole, reason, totpCode);
      setSelected(null);
      setFound(null);
      setReason("");
      setTotpCode("");
      setMessage(t("privileges.changed"));
      await refresh();
    } catch {
      setMessage(t("privileges.changeFailed"));
    } finally {
      setLoading(false);
    }
  };

  const findAccounts = async () => {
    const { users: matches } = await usersApi.search(search.trim());
    setFound(
      matches
        .filter(({ role_code }) => role_code === "athlete")
        .map(({ id, username, email, status }) => ({
          id,
          username,
          email,
          status,
          role: "athlete" as const,
        })),
    );
  };

  return (
    <div className="grid grid--gap-lg">
      <Card>
        <CardHeader>
          <CardTitle>{t("privileges.title")}</CardTitle>
          <CardDescription>{t("privileges.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <label>
            {t("privileges.sudoPassword")}
            <InputControl
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          <Button onClick={() => void activateSudo()} isLoading={loading} disabled={!password}>
            {t("privileges.reauthenticate")}
          </Button>
          {sudoUntil ? (
            <p>{t("privileges.sudoUntil", { time: new Date(sudoUntil).toLocaleTimeString() })}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("privileges.administrators")}</CardTitle>
          <CardDescription>{t("privileges.adminDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          {users.map((user) => (
            <div
              key={user.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-md)",
                borderBottom: "var(--control-border-width) solid var(--color-border)",
                paddingBottom: "var(--space-md)",
              }}
            >
              <div>
                <strong>{user.username ?? user.email ?? user.id}</strong>
                <div>
                  {t(`privileges.role.${user.role}`)} · {user.status} · {t("privileges.totp")}{" "}
                  {user.totpVerified ? t("privileges.verified") : t("privileges.missing")}
                </div>
              </div>
              <Button
                variant={user.role === "superadmin" ? "danger" : "secondary"}
                onClick={() => setSelected(user)}
                disabled={user.id === currentUser.id && user.role === "superadmin"}
              >
                {t(isPromotion(user.role) ? "privileges.promote" : "privileges.demote")}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("privileges.addLegalOfficer")}</CardTitle>
          <CardDescription>{t("privileges.addLegalOfficerDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid grid--gap-md"
            onSubmit={(event) => {
              event.preventDefault();
              findAccounts().catch(() => setMessage(t("users.error.generic")));
            }}
          >
            <label className="grid grid--gap-xs">
              {t("privileges.findAccount")}
              <InputControl
                type="search"
                required
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <Button type="submit" variant="secondary" disabled={!search.trim()}>
              {t("privileges.find")}
            </Button>
          </form>
          {found?.length === 0 ? <p role="status">{t("privileges.noAccounts")}</p> : null}
          <ul>
            {found?.map((account) => (
              <li key={account.id}>
                {account.username ?? account.id} · {account.email}{" "}
                <Button variant="secondary" size="sm" onClick={() => setSelected(account)}>
                  {t("privileges.makeLegalOfficer")}
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {selected ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {t("privileges.confirm", {
                action: t(
                  isPromotion(selected.role) ? "privileges.promotion" : "privileges.demotion",
                ),
              })}
            </CardTitle>
            <CardDescription>
              {t("privileges.roleChange", {
                user: selected.username ?? selected.email ?? selected.id,
                from: t(`privileges.role.${selected.role}`),
                to: t(`privileges.role.${NEXT_ROLE[selected.role]}`),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label>
              {t("privileges.justification")}
              <TextareaControl
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={4}
              />
            </label>
            <label>
              {t("privileges.freshCode")}
              <InputControl
                value={totpCode}
                onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
            <div style={{ display: "flex", gap: "var(--space-sm)" }}>
              <Button
                variant="primary"
                onClick={() => void commitRoleChange()}
                isLoading={loading}
                disabled={!reason.trim() || totpCode.length !== 6}
              >
                {t("privileges.commit")}
              </Button>
              <Button variant="ghost" onClick={() => setSelected(null)}>
                {t("common.cancel")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {message ? <p role="status">{message}</p> : null}
    </div>
  );
};

export default PrivilegeManagementPage;
