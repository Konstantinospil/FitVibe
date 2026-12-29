import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import type { ProgressPhotoPage } from "./users.body-progress.schemas.js";

const MEDIA_TABLE = "media";
/** `media.target_type` of a progress photo. */
const TARGET_TYPE = "body_progress";

export interface ProgressPhotoRow {
  id: string;
  storage_key: string;
  mime_type: string;
  bytes: number;
  /** The day as text: a date column would be read in the server's time zone. */
  taken_on: string;
  created_at: Date;
}

const ownPhotos = (userId: string, trx?: Knex.Transaction) =>
  (trx ?? db)(MEDIA_TABLE).where({ owner_id: userId, target_type: TARGET_TYPE });

const columns = (query: Knex.QueryBuilder, trx?: Knex.Transaction) =>
  query.select<ProgressPhotoRow[]>(
    "id",
    "storage_key",
    "mime_type",
    "bytes",
    (trx ?? db).raw("to_char(taken_on, 'YYYY-MM-DD') AS taken_on"),
    "created_at",
  );

/** One page of the athlete's own photos, newest day first. */
export async function listProgressPhotos(
  userId: string,
  { day, limit, offset }: ProgressPhotoPage,
): Promise<{ rows: ProgressPhotoRow[]; total: number }> {
  const matching = () =>
    ownPhotos(userId).modify((query) => {
      if (day) {
        void query.where({ taken_on: day });
      }
    });
  const [rows, count] = await Promise.all([
    columns(matching())
      .orderBy([
        { column: "media.taken_on", order: "desc" },
        { column: "created_at", order: "desc" },
        { column: "id", order: "desc" },
      ])
      .limit(limit)
      .offset(offset),
    matching().count<{ count: string }[]>({ count: "*" }),
  ]);
  return { rows, total: Number(count[0].count) };
}

export async function findProgressPhoto(
  userId: string,
  id: string,
  trx?: Knex.Transaction,
): Promise<ProgressPhotoRow | undefined> {
  const [row] = await columns(ownPhotos(userId, trx).where({ id }), trx);
  return row;
}

export async function insertProgressPhoto(
  photo: {
    id: string;
    userId: string;
    storageKey: string;
    fileUrl: string;
    mimeType: string;
    bytes: number;
    takenOn: string;
  },
  trx: Knex.Transaction,
): Promise<void> {
  await trx(MEDIA_TABLE).insert({
    id: photo.id,
    owner_id: photo.userId,
    target_type: TARGET_TYPE,
    target_id: photo.id,
    storage_key: photo.storageKey,
    file_url: photo.fileUrl,
    mime_type: photo.mimeType,
    media_type: "image",
    bytes: photo.bytes,
    taken_on: photo.takenOn,
  });
}

export async function deleteProgressPhoto(
  userId: string,
  id: string,
  trx: Knex.Transaction,
): Promise<void> {
  await ownPhotos(userId, trx).where({ id }).del();
}

/** Deletes the records of all photos; returns where their files are. */
export async function deleteAllProgressPhotos(
  userId: string,
  trx: Knex.Transaction,
): Promise<string[]> {
  const rows = await ownPhotos(userId, trx)
    .del()
    .returning<{ storage_key: string }[]>("storage_key");
  return rows.map((row) => row.storage_key);
}
