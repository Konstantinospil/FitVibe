import type React from "react";

/** A labelled form control. */
export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <label className="form-label">
    <span className="form-label-text">{label}</span>
    {children}
  </label>
);
