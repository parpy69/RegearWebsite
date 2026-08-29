import { randomBytes } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type {
  MediaKind,
  PutInput,
  RetrievedMedia,
  StorageProvider,
  StoredMedia,
} from "./types";

/**
 * Local-disk storage driver.
 *
 * Layout:
 *   <UPLOAD_DIR>/screenshots/<32-hex>.<ext>
 *   <UPLOAD_DIR>/videos/<32-hex>.<ext>
 *
 * Never expose this directory over static hosting — everything must go
 * through the auth-gated /api/uploads/[kind]/[filename] route.
 */

const SAFE_KEY_RE = /^[a-z0-9]{16,}\.[a-z0-9]{2,5}$/i;

export class LocalStorageProvider implements StorageProvider {
  readonly name = "local";
  private readonly root: string;

  constructor(root?: string) {
    this.root = root ?? path.join(process.cwd(), "uploads");
  }

  private dirFor(kind: MediaKind): string {
    return path.join(this.root, kind);
  }

  private diskPath(kind: MediaKind, key: string): string {
    if (!SAFE_KEY_RE.test(key)) {
      throw new Error(`Unsafe storage key: ${key}`);
    }
    return path.join(this.dirFor(kind), key);
  }

  async put({ bytes, mime, ext, kind }: PutInput): Promise<StoredMedia> {
    const dir = this.dirFor(kind);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }
    const key = `${randomBytes(16).toString("hex")}.${ext.toLowerCase()}`;
    const abs = this.diskPath(kind, key);
    await writeFile(abs, bytes);
    return {
      key,
      url: `/api/uploads/${kind}/${key}`,
      mime,
      size: bytes.byteLength,
    };
  }

  async get(kind: MediaKind, key: string): Promise<RetrievedMedia | null> {
    let abs: string;
    try {
      abs = this.diskPath(kind, key);
    } catch {
      return null;
    }
    try {
      const s = await stat(abs);
      const bytes = await readFile(abs);
      return { bytes, mime: mimeFromExt(key), size: s.size };
    } catch {
      return null;
    }
  }

  async delete(kind: MediaKind, key: string): Promise<void> {
    try {
      await unlink(this.diskPath(kind, key));
    } catch {
      // ignore — already gone / unsafe key
    }
  }

  keyFromUrl(url: string): { kind: MediaKind; key: string } | null {
    const m = /\/api\/uploads\/(screenshots|videos|verifications)\/([^/?#]+)/.exec(url);
    if (!m) return null;
    const kind = m[1] as MediaKind;
    const key = m[2];
    if (!SAFE_KEY_RE.test(key)) return null;
    return { kind, key };
  }
}

function mimeFromExt(key: string): string {
  const ext = path.extname(key).slice(1).toLowerCase();
  switch (ext) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}
