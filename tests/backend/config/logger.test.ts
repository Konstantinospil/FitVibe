import { createLogger } from "../../../apps/backend/src/config/logger.js";
import { logUserHash } from "../../../apps/backend/src/config/log-privacy.js";

const USER_ID = "6b1f0c1e-1111-4222-8333-444455556666";

function captureLog(write: (logger: ReturnType<typeof createLogger>) => void) {
  const lines: string[] = [];
  write(createLogger({ write: (line: string) => lines.push(line) }));
  return lines.map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("server log", () => {
  it("writes one JSON object per line with a readable level and time", () => {
    const [entry] = captureLog((logger) => logger.info({ userId: USER_ID }, "Done"));

    expect(entry).toMatchObject({ level: "info", msg: "Done", userHash: logUserHash(USER_ID) });
    expect(entry).not.toHaveProperty("userId");
    expect(new Date(entry.time as string).toISOString()).toBe(entry.time);
  });

  it("cleans messages, bare errors and errors without a message alike", () => {
    const failure = new Error(`No row for ${USER_ID} (anna@example.com)`);
    const entries = captureLog((logger) => {
      logger.warn(`Mail to anna@example.com for ${USER_ID}`);
      logger.error(failure);
      logger.error({ err: failure });
      logger.error({ error: failure }, "Named differently");
    });

    expect(entries).toHaveLength(4);
    expect(JSON.stringify(entries)).not.toContain(USER_ID);
    expect(JSON.stringify(entries)).not.toContain("anna@");
    expect(entries[1]).toMatchObject({
      err: { type: "Error" },
      msg: expect.any(String) as unknown,
    });
    expect(entries[2].msg).toBe(entries[1].msg);
    expect(entries[3]).toMatchObject({ error: { type: "Error" } });
  });
});
