import { afterEach, beforeAll, beforeEach, expect, it, jest } from "@jest/globals";
import fs from "node:fs/promises";
import request from "supertest";
import sharp from "sharp";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612270003_add_media_taken_on.js";
import { TRACKING_CONSENT_VERSION } from "../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import { executeAccountDeletion } from "../../../apps/backend/src/modules/users/dsr.service.js";
import {
  collectUserData,
  collectUserMediaFiles,
} from "../../../apps/backend/src/modules/users/users.export.service.js";
import { readStorageObject } from "../../../apps/backend/src/services/mediaStorage.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const PHOTOS = "/api/v1/users/me/body-progress/photos";
const CONSENT = "/api/v1/consent/daily-tracking";
const DAY_MS = 24 * 60 * 60 * 1000;
const MINOR_DATE_OF_BIRTH = `${new Date().getUTCFullYear() - 12}-01-01`;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);

/** Progress photos on a real database and real files (ADR-071, US-25.6). */
describeWithTestDatabase("Integration: progress photos", () => {
  let owner: SignedInAthlete;
  let other: SignedInAthlete;
  let image: Buffer;

  const as = (athlete: SignedInAthlete, verb: "get" | "post" | "delete", path: string) =>
    request(app)[verb](path).set("Authorization", athlete.bearer);
  const upload = (athlete: SignedInAthlete, takenOn = daysAgo(0), file = image) =>
    as(athlete, "post", PHOTOS)
      .field("takenOn", takenOn)
      .attach("photo", file, { filename: "me.png", contentType: "image/png" });
  const consent = (athlete: SignedInAthlete) =>
    as(athlete, "post", CONSENT).send({ version: TRACKING_CONSENT_VERSION });
  const storageKeys = (athlete: SignedInAthlete) =>
    db("media")
      .where({ owner_id: athlete.userId, target_type: "body_progress" })
      .pluck<string[]>("storage_key");
  const add = async (takenOn?: string) => {
    const response = await upload(owner, takenOn);
    expect(response.status).toBe(201);
    return response.body as { id: string; fileUrl: string; takenOn: string };
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
    image = await sharp({
      create: { width: 60, height: 80, channels: 3, background: { r: 20, g: 120, b: 200 } },
    })
      .withMetadata({ exif: { IFD0: { Copyright: "secret place" } } })
      .png()
      .toBuffer();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    owner = await signInNewAthlete(app, "photo-owner");
    other = await signInNewAthlete(app, "photo-other");
    expect((await consent(owner)).status).toBe(200);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("stores a re-encoded photo for a day, without metadata", async () => {
    const photo = await add(daysAgo(3));
    expect(photo.takenOn).toBe(daysAgo(3));

    const answer = await as(owner, "get", photo.fileUrl);
    expect(answer.status).toBe(200);
    expect(answer.headers["content-type"]).toBe("image/jpeg");
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const metadata = await sharp(answer.body as Buffer).metadata();
    expect([metadata.format, metadata.exif]).toEqual(["jpeg", undefined]);
  });

  it("lists by day and by page, newest day first, with the total", async () => {
    const older = await add(daysAgo(5));
    const newest = await add(daysAgo(1));
    const middle = await add(daysAgo(3));

    const all = (await as(owner, "get", PHOTOS)).body;
    expect(all.photos.map(({ id }: { id: string }) => id)).toEqual([
      newest.id,
      middle.id,
      older.id,
    ]);
    const page = (await as(owner, "get", `${PHOTOS}?limit=1&offset=1`)).body;
    expect(page).toMatchObject({ total: 3, limit: 1, offset: 1, photos: [{ id: middle.id }] });
    const day = (await as(owner, "get", `${PHOTOS}?day=${daysAgo(5)}`)).body;
    expect(day).toMatchObject({ total: 1, photos: [{ id: older.id }] });
  });

  it("hides a photo from everyone but its owner", async () => {
    const photo = await add();
    expect((await as(other, "get", photo.fileUrl)).status).toBe(404);
    expect((await as(other, "delete", photo.fileUrl)).status).toBe(404);
    expect((await as(other, "get", PHOTOS)).body.photos).toEqual([]);
    expect((await request(app).get(photo.fileUrl)).status).toBe(401);
    expect((await as(owner, "get", photo.fileUrl)).status).toBe(200);
  });

  it("needs the consent to add one, and leaves no file behind without it", async () => {
    const refused = await upload(other);
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("E.CONSENT.REQUIRED");
    expect(await storageKeys(other)).toEqual([]);
  });

  it("refuses an athlete under 13, also with an older consent", async () => {
    await db("profiles")
      .where({ user_id: owner.userId })
      .update({ date_of_birth: MINOR_DATE_OF_BIRTH });
    const refused = await upload(owner);
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("E.USER.AGE_RESTRICTED");
  });

  it("asks again after the text has changed, and still shows and deletes photos", async () => {
    const photo = await add();
    await db("user_consents")
      .where({ user_id: owner.userId })
      .update({ text_version: "2026-12-25" });

    expect((await upload(owner)).body.error.code).toBe("E.CONSENT.REQUIRED");
    expect((await as(owner, "get", photo.fileUrl)).status).toBe(200);
    expect((await as(owner, "delete", photo.fileUrl)).status).toBe(204);
  });

  it("refuses a day in the future, a wrong day, a missing image and a file that isn't one", async () => {
    expect((await upload(owner, daysAgo(-3))).body.error.code).toBe(
      "E.PROGRESS_PHOTO.DAY_IN_FUTURE",
    );
    expect((await upload(owner, "2026-02-30")).status).toBe(400);
    expect((await as(owner, "post", PHOTOS).field("takenOn", daysAgo(0))).status).toBe(422);
    expect((await upload(owner, daysAgo(0), Buffer.from("no image"))).status).toBe(422);
    expect(await storageKeys(owner)).toEqual([]);
  });

  it("deletes the image with its record", async () => {
    const photo = await add();
    const [key] = await storageKeys(owner);
    expect((await as(owner, "delete", photo.fileUrl)).status).toBe(204);
    expect((await as(owner, "delete", photo.fileUrl)).status).toBe(404);
    await expect(readStorageObject(key)).rejects.toThrow();
  });

  it("deletes every photo when the consent is withdrawn, also earlier ones", async () => {
    await add(daysAgo(400));
    await add();
    const keys = await storageKeys(owner);
    expect((await as(owner, "delete", CONSENT)).status).toBe(204);

    expect(await storageKeys(owner)).toEqual([]);
    for (const key of keys) {
      await expect(readStorageObject(key)).rejects.toThrow();
    }
  });

  it("withdraws nothing if an image can't be deleted", async () => {
    await add();
    jest.spyOn(fs, "rm").mockRejectedValueOnce(new Error("disk error"));
    expect((await as(owner, "delete", CONSENT)).status).toBe(500);

    expect(await storageKeys(owner)).toHaveLength(1);
    expect((await as(owner, "get", CONSENT)).body.consent.given).toBe(true);
  });

  it("never leaves a photo behind when adding and withdrawing at the same time", async () => {
    await Promise.all([upload(owner), as(owner, "delete", CONSENT), upload(owner)]);
    expect(await storageKeys(owner)).toEqual([]);
  });

  it("puts the image into the data export", async () => {
    const photo = await add(daysAgo(2));
    const name = `media/body_progress/${photo.id}.jpg`;
    const data = await collectUserData(owner.userId);
    expect(data.media).toEqual([
      expect.objectContaining({ id: photo.id, takenOn: daysAgo(2), archivePath: name }),
    ]);

    const [file] = await collectUserMediaFiles(owner.userId);
    expect(file.name).toBe(name);
    expect((await sharp(await fs.readFile(file.path)).metadata()).format).toBe("jpeg");

    await fs.rm(file.path);
    expect(await collectUserMediaFiles(owner.userId)).toEqual([]);
  });

  it("deletes the images with the account", async () => {
    await add();
    const [key] = await storageKeys(owner);
    await db("users").where({ id: owner.userId }).update({ status: "pending_deletion" });
    await executeAccountDeletion(owner.userId);
    await expect(readStorageObject(key)).rejects.toThrow();
  });

  it("gives earlier photos the day of their upload, and can be rolled back", async () => {
    const photo = await add();
    const trx = await db.transaction();
    try {
      await down(trx);
      await trx("media").where({ id: photo.id }).update({ created_at: "2026-09-30T10:00:00Z" });
      await up(trx);
      const row = await trx("media")
        .where({ id: photo.id })
        .first(trx.raw("to_char(taken_on, 'YYYY-MM-DD') AS day"));
      expect(row).toEqual({ day: "2026-09-30" });
    } finally {
      await trx.rollback();
    }
  });
});
