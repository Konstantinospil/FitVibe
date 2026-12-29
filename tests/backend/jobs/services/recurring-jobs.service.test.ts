import { readFileSync } from "node:fs";
import path from "node:path";

import { SHARED_JOB_TYPES } from "../../../../apps/backend/src/jobs/services/job.handlers.js";
import { queueService } from "../../../../apps/backend/src/jobs/services/queue.factory.js";
import {
  AUDIT_OUTBOX_FLUSH_INTERVAL_MS,
  startRecurringJobs,
} from "../../../../apps/backend/src/jobs/services/recurring-jobs.service.js";

jest.mock("../../../../apps/backend/src/jobs/services/queue.factory.js", () => ({
  queueService: { scheduleRecurring: jest.fn(), enqueue: jest.fn() },
}));

const ADR_037 = path.resolve(
  __dirname,
  "../../../../docs/2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-037-durable-production-job-queue.md",
);

describe("recurring jobs", () => {
  it("schedules the replay of stored audit records", async () => {
    await startRecurringJobs();

    expect(queueService.scheduleRecurring).toHaveBeenCalledWith(
      { name: "audit.outbox.flush", payload: {} },
      AUDIT_OUTBOX_FLUSH_INTERVAL_MS,
    );
  });

  it("ADR-037 lists exactly the job types that exist", () => {
    const documented = [...readFileSync(ADR_037, "utf8").matchAll(/^\| `([a-z._-]+)` +\|/gm)].map(
      (match) => match[1],
    );

    expect(documented.sort()).toEqual([...SHARED_JOB_TYPES].sort());
  });
});
