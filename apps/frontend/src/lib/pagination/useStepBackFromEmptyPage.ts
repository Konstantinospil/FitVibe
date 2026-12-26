import { useEffect, type Dispatch, type SetStateAction } from "react";

/**
 * Goes one page back when the current page of an offset-paged list has become
 * empty, for example after its last entry was removed. Used with `Pager`.
 */
export function useStepBackFromEmptyPage(
  pageIsGone: boolean,
  pageSize: number,
  setOffset: Dispatch<SetStateAction<number>>,
): void {
  useEffect(() => {
    if (pageIsGone) {
      setOffset((offset) => Math.max(0, offset - pageSize));
    }
  }, [pageIsGone, pageSize, setOffset]);
}
