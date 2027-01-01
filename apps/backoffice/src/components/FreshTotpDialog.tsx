import { useState, type FormEvent } from "react";
import { ModalDialog } from "./ModalDialog";
import { Button } from "./ui/Button";
import { useUiText } from "../i18n/ui";

type Props = {
  actionLabel: string;
  onConfirm: (totpCode: string) => Promise<void>;
  onCancel: () => void;
};

/**
 * Issue 557: One-time MFA challenge for identity-impacting administrator actions.
 * Native modal focus management avoids password or TOTP codes in URLs/storage.
 */
export function FreshTotpDialog({ actionLabel, onConfirm, onCancel }: Props) {
  const t = useUiText();
  const [totpCode, setTotpCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(totpCode) || pending) {
      return;
    }
    setPending(true);
    setError(false);
    try {
      await onConfirm(totpCode);
    } catch {
      setError(true);
      setTotpCode("");
    } finally {
      setPending(false);
    }
  };

  return (
    <ModalDialog
      titleId="fresh-totp-title"
      descriptionId="fresh-totp-description"
      onCancel={() => {
        if (!pending) {
          onCancel();
        }
      }}
    >
      <form onSubmit={(event) => void submit(event)} className="grid grid--gap-md">
        <h2 id="fresh-totp-title">{t("mfa.title")}</h2>
        <p id="fresh-totp-description">{t("mfa.description", { action: actionLabel })}</p>
        <label htmlFor="fresh-totp-input">{t("mfa.code")}</label>
        <input
          id="fresh-totp-input"
          type="text"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoFocus
          required
          value={totpCode}
          onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          disabled={pending}
        />
        {error && <p role="alert">{t("mfa.error")}</p>}
        <div className="flex flex--gap-sm">
          <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={pending || totpCode.length !== 6} isLoading={pending}>
            {t("mfa.confirm")}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
