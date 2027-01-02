import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import { isCommonPassword } from "./common-passwords.blocklist.js";

/** The password for the administrator that the seed creates in a new database. */
export function requireSeedAdminPassword(password: string | undefined): string {
  const { privilegedMinLengthFloor } = AUTH_SECURITY_POLICY.password;
  if (!password || password.length < privilegedMinLengthFloor) {
    throw new Error(
      `ADMIN_PASSWORD must be configured with at least ${privilegedMinLengthFloor} characters ` +
        "before seeding the administrator",
    );
  }
  if (isCommonPassword(password)) {
    throw new Error("ADMIN_PASSWORD is a common or published example password; choose another");
  }
  return password;
}
