/**
 * Storage layer entry point.
 *
 * Drivers: `local` (disk), `db` (Postgres), `blob` (Vercel Blob).
 * Default: blob when BLOB_READ_WRITE_TOKEN is set, else db on Vercel, else local.
 */

import { env } from "@/lib/env";
import { BlobStorageProvider } from "./blob";
import { DbStorageProvider } from "./db";
import { LocalStorageProvider } from "./local";
import type { StorageProvider } from "./types";

let cached: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  if (cached) return cached;
  switch (env.STORAGE_DRIVER) {
    case "local":
      cached = new LocalStorageProvider(env.UPLOAD_DIR);
      return cached;
    case "db":
      cached = new DbStorageProvider();
      return cached;
    case "blob":
      cached = new BlobStorageProvider();
      return cached;
    default: {
      const _exhaustive: never = env.STORAGE_DRIVER;
      throw new Error(`Unhandled STORAGE_DRIVER: ${String(_exhaustive)}`);
    }
  }
}

export function resetStorageCache(): void {
  cached = null;
}

export type { MediaKind, StorageProvider, StoredMedia } from "./types";
