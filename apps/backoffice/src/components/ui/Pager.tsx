import type React from "react";
import { useUiText } from "../../i18n/ui";
import { Button } from "./Button";

export interface PagerProps {
  /** Zero-based. */
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

/** Previous and next for a paged list; nothing when everything fits on one page. */
export const Pager: React.FC<PagerProps> = ({ page, pageSize, total, onChange }) => {
  const t = useUiText();
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1 && page === 0) {
    return null;
  }
  return (
    <nav className="flex flex--gap-md flex--align-center" aria-label={t("common.pages")}>
      <Button variant="secondary" disabled={page === 0} onClick={() => onChange(page - 1)}>
        {t("common.previous")}
      </Button>
      <span>{t("common.pageOf", { number: page + 1, count: Math.max(pages, page + 1) })}</span>
      <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>
        {t("common.next")}
      </Button>
    </nav>
  );
};
