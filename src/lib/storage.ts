import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

/**
 * Private file storage for patient photos. Nothing here is ever public: files
 * are written and read only by server code, after the caller's permission
 * check (src/lib/scans.ts).
 *
 *   - S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY set
 *       → an S3-compatible bucket (the Railway bucket on the live site).
 *   - otherwise STORAGE_DIR set
 *       → plain files in that folder. For local development and
 *         scripts/role-tests.ts only: a server's own disk is wiped on every deploy.
 *   - neither → storage is off and uploads answer "storage_not_configured".
 */

type Driver =
  | { kind: "s3"; client: S3Client; bucket: string }
  | { kind: "dir"; dir: string }
  | null;

let cached: Driver | undefined;

function driver(): Driver {
  if (cached !== undefined) return cached;
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION, S3_FORCE_PATH_STYLE, STORAGE_DIR } = process.env;
  if (S3_ENDPOINT && S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY) {
    cached = {
      kind: "s3",
      bucket: S3_BUCKET,
      client: new S3Client({
        endpoint: S3_ENDPOINT,
        region: S3_REGION || "auto",
        forcePathStyle: S3_FORCE_PATH_STYLE === "true",
        credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
      }),
    };
  } else if (STORAGE_DIR) {
    cached = { kind: "dir", dir: path.resolve(STORAGE_DIR) };
  } else {
    cached = null;
  }
  return cached;
}

export function storageConfigured(): boolean {
  return driver() !== null;
}

/** Keys are built by our own code (never from user input); this is a second guard for the folder driver. */
function filePath(dir: string, key: string): string {
  if (!/^[a-z0-9][a-z0-9/._-]*$/i.test(key) || key.includes("..")) throw new Error("Invalid storage key");
  return path.join(dir, ...key.split("/"));
}

export async function putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
  const d = driver();
  if (!d) throw new Error("Storage is not configured");
  if (d.kind === "s3") {
    await d.client.send(new PutObjectCommand({ Bucket: d.bucket, Key: key, Body: body, ContentType: contentType }));
    return;
  }
  const file = filePath(d.dir, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
}

/** The file's bytes, or null when it is not there. */
export async function getObject(key: string): Promise<Uint8Array | null> {
  const d = driver();
  if (!d) throw new Error("Storage is not configured");
  try {
    if (d.kind === "s3") {
      const res = await d.client.send(new GetObjectCommand({ Bucket: d.bucket, Key: key }));
      return res.Body ? await res.Body.transformToByteArray() : null;
    }
    return new Uint8Array(await fs.readFile(filePath(d.dir, key)));
  } catch (e) {
    const err = e as { name?: string; code?: string };
    if (err.name === "NoSuchKey" || err.name === "NotFound" || err.code === "ENOENT") return null;
    throw e;
  }
}

/** Removes files. Missing files are not an error. */
export async function deleteObjects(keys: string[]): Promise<void> {
  const d = driver();
  if (!d || keys.length === 0) return;
  if (d.kind === "s3") {
    await d.client.send(
      new DeleteObjectsCommand({ Bucket: d.bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }),
    );
    return;
  }
  await Promise.all(keys.map((key) => fs.rm(filePath(d.dir, key), { force: true })));
}
