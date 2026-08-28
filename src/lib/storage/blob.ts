import { randomBytes } from "node:crypto";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import type {
  MediaKind,
  PutInput,
  RetrievedMedia,
  StorageProvider,
  StoredMedia,
} from "./types";

/**
 * Vercel Blob storage driver.
 *
 * Bytes live in Vercel Blob; we keep a thin MediaObject row (mime/size/
 * remoteUrl) so `/api/uploads/...` can still enforce ACLs by proxying the
 * fetch. Client-side uploads (large videos) register the same way via
 * `registerRemoteMedia`.
 */

const SAFE_KEY_RE = /^[a-z0-9]{16,}\.[a-z0-9]{2,5}$/i;

export class BlobStorageProvider implements StorageProvider {
  readonly name = "blob";

  async put({ bytes, mime, ext, kind }: PutInput): Promise<StoredMedia> {
    const key = `${randomBytes(16).toString("hex")}.${ext.toLowerCase()}`;
    const pathname = `regear/${kind}/${key}`;
    const data = bytes instanceof Buffer ? bytes : Buffer.from(bytes);
    const blob = await put(pathname, data, {
      access: "public",
      contentType: mime,
      addRandomSuffix: false,
    });
    await prisma.mediaObject.create({
      data: {
        kind,
        key,
        mime,
        size: data.byteLength,
        remoteUrl: blob.url,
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
      select: { remoteUrl: true, data: true, mime: true, size: true },
    });
    if (!row) return null;
    if (row.remoteUrl) {
      const res = await fetch(row.remoteUrl);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return { bytes: buf, mime: row.mime, size: row.size || buf.byteLength };
    }
    if (row.data) {
      return { bytes: Buffer.from(row.data), mime: row.mime, size: row.size };
    }
    return null;
  }

  async delete(kind: MediaKind, key: string): Promise<void> {
    if (!SAFE_KEY_RE.test(key)) return;
    const row = await prisma.mediaObject
      .findUnique({
        where: { kind_key: { kind, key } },
        select: { remoteUrl: true },
      })
      .catch(() => null);
    if (row?.remoteUrl) {
      await del(row.remoteUrl).catch(() => {});
    }
    await prisma.mediaObject
      .delete({ where: { kind_key: { kind, key } } })
      .catch(() => {});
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

/**
 * Attach an already-uploaded Vercel Blob object to our ACL-gated URL scheme.
 * Used after `@vercel/blob/client` `upload()` so large files never transit
 * the serverless request body.
 */
export async function registerRemoteMedia(input: {
  kind: MediaKind;
  mime: string;
  size: number;
  remoteUrl: string;
  ext: string;
}): Promise<StoredMedia> {
  const key = `${randomBytes(16).toString("hex")}.${input.ext.toLowerCase()}`;
  await prisma.mediaObject.create({
    data: {
      kind: input.kind,
      key,
      mime: input.mime,
      size: input.size,
      remoteUrl: input.remoteUrl,
    },
  });
  return {
    key,
    url: `/api/uploads/${input.kind}/${key}`,
    mime: input.mime,
    size: input.size,
  };
}
