import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type {
  MediaKind,
  PutInput,
  RetrievedMedia,
  StorageProvider,
  StoredMedia,
} from "./types";

/**
 * Postgres-backed storage driver.
 *
 * Used on Vercel (and any serverless host) where the filesystem is read-only
 * / ephemeral. Bytes live in `MediaObject`; URLs stay identical to the local
 * driver so ACL routes and existing screenshotUrl columns keep working.
 */

const SAFE_KEY_RE = /^[a-z0-9]{16,}\.[a-z0-9]{2,5}$/i;

export class DbStorageProvider implements StorageProvider {
  readonly name = "db";

  async put({ bytes, mime, ext, kind }: PutInput): Promise<StoredMedia> {
    const key = `${randomBytes(16).toString("hex")}.${ext.toLowerCase()}`;
    const data = new Uint8Array(bytes);
    await prisma.mediaObject.create({
      data: {
        kind,
        key,
        mime,
        size: data.byteLength,
        data,
      },
    });
    return {
      key,
      url: `/api/uploads/${kind}/${key}`,
      mime,
      size: data.byteLength,
    };
  }

  async get(kind: MediaKind, key: string): Promise<RetrievedMedia | null> {
    if (!SAFE_KEY_RE.test(key)) return null;
    const row = await prisma.mediaObject.findUnique({
      where: { kind_key: { kind, key } },
      select: { data: true, mime: true, size: true },
    });
    if (!row) return null;
    if (!row.data) return null;
    return { bytes: Buffer.from(row.data), mime: row.mime, size: row.size };
  }

  async delete(kind: MediaKind, key: string): Promise<void> {
    if (!SAFE_KEY_RE.test(key)) return;
    await prisma.mediaObject
      .delete({ where: { kind_key: { kind, key } } })
      .catch(() => {
        // already gone / never existed
      });
  }

  keyFromUrl(url: string): { kind: MediaKind; key: string } | null {
    const m = /\/api\/uploads\/(screenshots|videos|verifications)\/([^/?#]+)/.exec(
      url,
    );
    if (!m) return null;
    const kind = m[1] as MediaKind;
    const key = m[2];
    if (!SAFE_KEY_RE.test(key)) return null;
    return { kind, key };
  }
}
