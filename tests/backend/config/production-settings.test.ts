import { findSettingProblems } from "../../../apps/backend/src/config/production-settings.js";

const SECRET = "ab".repeat(32);
const VALID = {
  PGPASSWORD: SECRET,
  TOTP_ENCRYPTION_KEY: SECRET,
  FRONTEND_URL: "https://fitvibe.example",
};

const problems = (changes: Record<string, string | undefined>, newDatabase = false) =>
  findSettingProblems({ ...VALID, ...changes }, { newDatabase }).map(({ setting }) => setting);

describe("settings of a production server (ADR-090)", () => {
  it("accepts a complete set", () => {
    expect(problems({})).toEqual([]);
    expect(problems({ EMAIL_ENABLED: "true", SMTP_USER: "mail", SMTP_PASS: "secret" })).toEqual([]);
  });

  it("names every problem at once", () => {
    expect(
      findSettingProblems(
        { METRICS_ENABLED: "true", EMAIL_ENABLED: "true" },
        { newDatabase: true },
      ).map(({ setting }) => setting),
    ).toEqual([
      "POSTGRES_PASSWORD",
      "TOTP_ENCRYPTION_KEY",
      "METRICS_TOKEN",
      "ADMIN_PASSWORD",
      "FRONTEND_URL",
      "SMTP_USER",
      "SMTP_PASS",
    ]);
  });

  it.each([
    ["a short database password", { PGPASSWORD: "only-15-letters" }, "POSTGRES_PASSWORD"],
    ["a key of the wrong length", { TOTP_ENCRYPTION_KEY: "abcd" }, "TOTP_ENCRYPTION_KEY"],
    ["an address without a protocol", { FRONTEND_URL: "fitvibe.example" }, "FRONTEND_URL"],
    ["another protocol", { FRONTEND_URL: "ftp://fitvibe.example" }, "FRONTEND_URL"],
    ["secure cookies without https", { FRONTEND_URL: "http://fitvibe.example" }, "COOKIE_SECURE"],
  ])("refuses %s", (_case, changes, setting) => {
    expect(problems(changes)).toEqual([setting]);
  });

  it("allows http once secure cookies are off", () => {
    expect(problems({ FRONTEND_URL: "http://localhost", COOKIE_SECURE: "false" })).toEqual([]);
  });

  it("needs the administrator's password only for a new database", () => {
    expect(problems({}, false)).toEqual([]);
    expect(problems({}, true)).toEqual(["ADMIN_PASSWORD"]);
    expect(problems({ ADMIN_PASSWORD: "change_me_in_production" }, true)).toEqual([
      "ADMIN_PASSWORD",
    ]);
    expect(problems({ ADMIN_PASSWORD: SECRET }, true)).toEqual([]);
  });

  it("never repeats a value in a message", () => {
    const secret = "my-secret-value";
    const messages = findSettingProblems(
      {
        PGPASSWORD: secret,
        TOTP_ENCRYPTION_KEY: secret,
        ADMIN_PASSWORD: secret,
        FRONTEND_URL: secret,
      },
      { newDatabase: true },
    ).map(({ message }) => message);
    expect(messages).toHaveLength(4);
    expect(messages.join()).not.toContain(secret);
  });
});
