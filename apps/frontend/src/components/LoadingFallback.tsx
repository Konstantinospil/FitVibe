import { useTranslation } from "react-i18next";

export interface LoadingFallbackProps {
  /**
   * "screen" fills the viewport (nothing else is rendered yet);
   * "content" fills the page area inside the app shell, below the header.
   */
  fill?: "screen" | "content";
}

// `data-ssr-loading-fallback` tells main.tsx that server HTML is incomplete and
// must be mounted fresh rather than hydrated.
export function LoadingFallback({ fill = "screen" }: LoadingFallbackProps) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex--center w-full"
      data-component="loading-fallback"
      data-fill={fill}
      data-ssr-loading-fallback="true"
      role="status"
      aria-live="polite"
    >
      {t("loading.app")}
    </div>
  );
}
