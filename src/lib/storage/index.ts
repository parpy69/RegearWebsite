/**
 * Storage layer entry point.
 *
 * The rest of the app calls `getStorage()` and never sees a concrete driver.
 * Adding S3/R2/GCS is a one-file change: implement `StorageProvider`, extend
 * the `STORAGE_DRIVER` enum in `src/lib/env.ts`, and add a case here.
 *
 * On Vercel the filesystem is read-only, so we default to the `db` driver
 * (Postgres / Neon) unless STORAGE_DRIVER is set explicitly.
 */

import { env } from "@/lib/env";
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
