import type React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";

export interface PagerProps {
  /** Index of the first record on the current page. */
  offset: number;
  /** Records per page; Previous and Next move by this many. */
  pageSize: number;
  /** Whether records exist after the current page. */
  hasNext: boolean;
  /** Called with the offset of the page to show. */
  onChange: (offset: number) => void;
}

/**
 * Previous and Next buttons for an offset-paged list (ADR-055). Previous is
 * disabled on the first page and Next once the last page is shown.
 */
export const Pager: React.FC<PagerProps> = ({ offset, pageSize, hasNext, onChange }) => {
  const { t } = useTranslation();
  return (
    <div data-component="pager">
      <Button
        size="sm"
        variant="ghost"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - pageSize))}
      >
        {t("actions.previous")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!hasNext}
        onClick={() => onChange(offset + pageSize)}
      >
        {t("actions.next")}
      </Button>
    </div>
  );
};
