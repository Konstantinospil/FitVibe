import {
  cleanLogFields,
  cleanLogText,
  logUserHash,
  REDACTED,
  shortenIpAddress,
} from "../../../apps/backend/src/config/log-privacy.js";

const USER_ID = "6b1f0c1e-1111-4222-8333-444455556666";
const SESSION_ID = "0d9e8f7a-2222-4333-9444-555566667777";
const USER_HASH = logUserHash(USER_ID);

describe("log privacy (ADR-077)", () => {
  it("gives a user the same short hash every time, without the ID in it", () => {
    expect(USER_HASH).toMatch(/^[0-9a-f]{16}$/);
    expect(logUserHash(USER_ID.toUpperCase())).toBe(USER_HASH);
    expect(logUserHash(SESSION_ID)).not.toBe(USER_HASH);
    expect(USER_ID.replace(/-/g, "")).not.toContain(USER_HASH);
  });

  it("depends on the server's secret, so nobody can compute it from a list of IDs", async () => {
    const original = process.env.TOTP_ENCRYPTION_KEY;
    const hashWith = async (secret: string | undefined): Promise<string> => {
      jest.resetModules();
      if (secret === undefined) {
        delete process.env.TOTP_ENCRYPTION_KEY;
      } else {
        process.env.TOTP_ENCRYPTION_KEY = secret;
      }
      const fresh = await import("../../../apps/backend/src/config/log-privacy.js");
      return fresh.logUserHash(USER_ID);
    };
    try {
      const other = await hashWith("ab".repeat(32));
      expect(other).not.toBe(USER_HASH);
      expect(await hashWith("ab".repeat(32))).toBe(other);
      // Without a secret the key is random: never a guessable hash.
      expect(await hashWith(undefined)).not.toBe(await hashWith(undefined));
      expect(await hashWith("too short")).not.toBe(await hashWith("too short"));
    } finally {
      process.env.TOTP_ENCRYPTION_KEY = original;
      jest.resetModules();
    }
  });

  it("replaces user IDs under every name, also inside job payloads", () => {
    const fields = {
      userId: USER_ID,
      actor_user_id: USER_ID,
      ownerId: USER_ID,
      payload: { userId: USER_ID, sessionId: SESSION_ID, list: [USER_ID] },
    };

    expect(cleanLogFields(fields)).toEqual({
      userHash: USER_HASH,
      actor_user_hash: USER_HASH,
      ownerHash: USER_HASH,
      payload: { userHash: USER_HASH, sessionId: SESSION_ID, list: [`[id:${USER_HASH}]`] },
    });
    expect(fields.userId).toBe(USER_ID);
  });

  it("hashes an ID in a field nobody has classified", () => {
    expect(cleanLogFields({ somethingNew: USER_ID, requestId: SESSION_ID })).toEqual({
      somethingNew: `[id:${USER_HASH}]`,
      requestId: SESSION_ID,
    });
  });

  it("withholds secrets, contact details and file names at any depth", () => {
    expect(
      cleanLogFields({
        to: "anna@example.com",
        filename: "Anna in Rome.jpg",
        nested: { deeper: { password: "x", accessToken: "y", alias: "anna" } },
        headers: { "Set-Cookie": "z" },
      }),
    ).toEqual({
      to: REDACTED,
      filename: REDACTED,
      nested: { deeper: { password: REDACTED, accessToken: REDACTED, alias: REDACTED } },
      headers: { "Set-Cookie": REDACTED },
    });
  });

  it("cleans errors, including what PostgreSQL adds to them", () => {
    const error = Object.assign(
      new Error('invalid input syntax for type date: "17 May 1990" for anna@example.com'),
      { code: "22007", detail: "Failing row contains (anna, 71.5)." },
    );

    const { err } = cleanLogFields({ err: error }) as { err: Record<string, unknown> };

    expect(err).toMatchObject({
      type: "Error",
      code: "22007",
      detail: REDACTED,
      message: 'invalid input syntax for type date: "[value]" for [email]',
    });
    expect(err.stack).toEqual(expect.not.stringContaining("anna@example.com"));
    expect(err.stack).toEqual(expect.stringContaining("log-privacy.test"));
  });

  it("removes one-time tokens and IDs from addresses in text", () => {
    expect(cleanLogText(`GET https://fit.example/verify?token=abc failed`)).toBe(
      "GET https://fit.example/verify failed",
    );
    expect(cleanLogText(`avatars/${USER_ID}/a.webp`)).toBe(`avatars/[id:${USER_HASH}]/a.webp`);
    expect(cleanLogText("Is it ready? Yes #1")).toBe("Is it ready? Yes #1");
  });

  it.each([
    ["203.0.113.77", "203.0.113.0"],
    ["::ffff:203.0.113.77", "203.0.113.0"],
    ["2001:db8:1:2::9", "2001:db8::"],
    ["::1", "::"],
    ["anna", REDACTED],
  ])("shortens the address %s to %s", (address, expected) => {
    expect(shortenIpAddress(address)).toBe(expected);
    expect(cleanLogFields({ ip: address, remoteAddress: address })).toEqual({
      ip: expected,
      remoteAddress: expected,
    });
  });

  it("copes with loops, dates, binary data and empty values", () => {
    const when = new Date(0);
    const loop: Record<string, unknown> = {
      when,
      raw: Buffer.from("x"),
      none: null,
      password: undefined,
      count: 3,
    };
    loop.self = loop;
    const shared = { a: 1 };

    expect(cleanLogFields({ ...loop, loop, first: shared, second: shared })).toEqual({
      when,
      raw: "[binary]",
      none: null,
      password: undefined,
      count: 3,
      self: expect.objectContaining({ self: "[omitted]" }) as unknown,
      loop: expect.objectContaining({ self: "[omitted]" }) as unknown,
      first: shared,
      second: shared,
    });
  });
});
