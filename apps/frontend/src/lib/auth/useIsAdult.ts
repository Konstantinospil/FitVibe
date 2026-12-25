import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "../../services/accountApi";
import { CURRENT_USER_QUERY_KEY } from "./useCurrentUserId";

/**
 * Whether adults-only features are open to the account (FR-017). Undefined while
 * the profile loads, and false if it can't be loaded. The server decides and checks every request again; this only
 * keeps the app from offering what it would refuse.
 */
export function useIsAdult(): boolean | undefined {
  const profile = useQuery({ queryKey: CURRENT_USER_QUERY_KEY, queryFn: getCurrentUser });
  return profile.isError ? false : profile.data?.isAdult;
}
