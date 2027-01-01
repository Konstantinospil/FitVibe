import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  titleId: string;
  descriptionId: string;
  onCancel: () => void;
  children: ReactNode;
};

/** A native modal dialog that is open for as long as its parent renders it. */
export function ModalDialog({ titleId, descriptionId, onCancel, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        // Escape closes the dialog only through the controlled parent.
        // Prevent native close events from effect cleanup from cancelling a
        // replacement dialog during React StrictMode remounting.
        event.preventDefault();
        onCancel();
      }}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      style={{
        border: "var(--control-border-width) solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        background: "var(--color-surface)",
        color: "var(--color-text-primary)",
        maxWidth: "min(90vw, var(--modal-width-sm))",
      }}
    >
      {children}
    </dialog>
  );
}
