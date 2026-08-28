/**
 * Storage provider contract.
 *
 * Every driver (local disk, S3, R2, GCS, ...) implements this shape. The rest
 * of the app never imports concrete drivers — everything goes through
 * `getStorage()` in `./index.ts`, keeping swap-out to a one-file change.
 */

export type MediaKind = "screenshots" | "videos" | "verifications";

export interface PutInput {
  bytes: Buffer;
  mime: string;
  ext: string;
  kind: MediaKind;
}

export interface StoredMedia {
  /** Opaque identifier the provider uses to look the file up again. */
  key: string;
  /** URL the client should render — always routed through /api/uploads/... */
  url: string;
  mime: string;
  size: number;
}

export interface RetrievedMedia {
  bytes: Buffer;
  mime: string;
  size: number;
}

export interface StorageProvider {
  readonly name: string;

  put(input: PutInput): Promise<StoredMedia>;

  /**
   * Retrieve a previously stored file. Return `null` if the key isn't found
   * (drivers must never throw for missing files — that's a 404 concern).
   */
  get(kind: MediaKind, key: string): Promise<RetrievedMedia | null>;

  /** Idempotent delete — no error if the file is already gone. */
  delete(kind: MediaKind, key: string): Promise<void>;

  /**
   * Reverse-lookup helper: given a public URL previously returned by `put`,
   * extract the storage key. Returns `null` if the URL doesn't belong to
   * this provider or is malformed. Used when a submission is replacing an
   * existing file so the old one can be evicted.
   */
  keyFromUrl(url: string): { kind: MediaKind; key: string } | null;
}
