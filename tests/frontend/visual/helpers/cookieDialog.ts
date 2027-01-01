import { readFileSync } from "node:fs";

/** The cookie dialog's texts as the server answers them; a new database starts with these. */
export const cookieDialogTexts = (
  JSON.parse(
    readFileSync(
      new URL("../../../../apps/backend/src/db/fixtures/legal-texts/cookie.json", import.meta.url),
      "utf8",
    ),
  ) as { en: Record<string, unknown> }
).en;
