import { HttpError } from "../../utils/http.js";
import { usernameSchema } from "../auth/auth.schemas.js";
import { checkAliasAvailable } from "./users.repository.js";

export async function ensureUsernameAvailable(userId: string, username: string): Promise<void> {
  const available = await checkAliasAvailable(username, userId);
  if (!available) {
    throw new HttpError(409, "USER_USERNAME_TAKEN", "USER_USERNAME_TAKEN");
  }
}

export function ensureUsernameFormat(username: string): void {
  if (!usernameSchema.safeParse(username).success) {
    throw new HttpError(422, "USER_USERNAME_INVALID", "USER_USERNAME_INVALID");
  }
}
