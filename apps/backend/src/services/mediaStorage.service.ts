import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import { isInsideDirectory } from "../utils/path-containment.js";

function getStorageRoot(): string {
  if (!env.mediaStorageRoot) {
    throw new Error("MEDIA_STORAGE_ROOT is not configured");
  }
  return path.resolve(env.mediaStorageRoot);
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

function extensionFromMime(mime: string): string {
  if (mime === "image/png") {
    return ".png";
  }
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return ".jpg";
  }
  if (mime === "image/webp") {
    return ".webp";
  }
  return "";
}

function normalizeKey(...segments: string[]): string {
  return segments.join("/").replace(/\\/g, "/");
}

/**
 * Safely resolve a storage path, preventing path traversal attacks.
 * @param storageKey - The storage key to resolve
 * @returns The resolved absolute path
 * @throws Error if the resolved path escapes the storage root (path traversal attempt)
 */
function resolveStoragePath(storageKey: string): string {
  // Remove any path traversal attempts (../, ..\, etc.)
  const sanitized = storageKey.replace(/\.\./g, "").replace(/^[\\/]+/, "");

  const parts = sanitized.split(/[\\/]+/).filter((part) => {
    // Filter out empty parts, dots, and any remaining parent directory references
    return part && part !== "." && part !== ".." && part.length > 0;
  });

  const storageRoot = getStorageRoot();
  const resolvedPath = path.join(storageRoot, ...parts);

  // CRITICAL SECURITY CHECK: Ensure the resolved path is within STORAGE_ROOT
  // This prevents path traversal attacks (OWASP A01:2021 - Broken Access Control)
  const normalizedResolved = path.resolve(resolvedPath);

  if (!isInsideDirectory(storageRoot, normalizedResolved)) {
    throw new Error(`Path traversal attempt detected: ${storageKey}`);
  }

  return normalizedResolved;
}

/** Folders under the storage root, one per kind of media. */
export const MEDIA_FOLDERS = {
  avatars: "avatars",
  progress: "progress",
  sessions: "sessions",
} as const;

export type MediaFolder = (typeof MEDIA_FOLDERS)[keyof typeof MEDIA_FOLDERS];

/** Writes a file under <folder>/<ownerId>/ with a random name; returns its storage key. */
export async function saveMediaFile(
  folder: MediaFolder,
  ownerId: string,
  buffer: Buffer,
  mimeType: string,
) {
  const ext = extensionFromMime(mimeType) || ".bin";
  const dir = path.join(getStorageRoot(), folder, ownerId);
  await ensureDir(dir);
  const fileName = `${crypto.randomUUID()}${ext}`;
  await fs.writeFile(path.join(dir, fileName), buffer);
  return {
    storageKey: normalizeKey(folder, ownerId, fileName),
    bytes: buffer.length,
  };
}

export function saveUserAvatarFile(userId: string, buffer: Buffer, mimeType: string) {
  return saveMediaFile(MEDIA_FOLDERS.avatars, userId, buffer, mimeType);
}

export function saveUserProgressPhotoFile(userId: string, buffer: Buffer, mimeType: string) {
  return saveMediaFile(MEDIA_FOLDERS.progress, userId, buffer, mimeType);
}

/** Deletes the files; one that is already gone is no error, any other failure is. */
export async function removeStorageObjects(storageKeys: string[]): Promise<void> {
  await Promise.all(storageKeys.map((key) => fs.rm(resolveStoragePath(key), { force: true })));
}

/** The file's absolute path, or null if there is no such file. */
export async function findStorageObjectPath(storageKey: string): Promise<string | null> {
  const fullPath = resolveStoragePath(storageKey);
  try {
    await fs.access(fullPath);
    return fullPath;
  } catch {
    return null;
  }
}

export async function readStorageObject(storageKey: string): Promise<Buffer> {
  const fullPath = resolveStoragePath(storageKey);
  return fs.readFile(fullPath);
}

export async function deleteStorageObject(storageKey: string): Promise<void> {
  const fullPath = resolveStoragePath(storageKey);
  try {
    await fs.access(fullPath);
    await fs.rm(fullPath, { force: true });
  } catch (error) {
    // If file doesn't exist, throw an error
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`Storage object not found: ${storageKey}`);
    }
    throw error;
  }
}
