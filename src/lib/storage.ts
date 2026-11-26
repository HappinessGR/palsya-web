import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Private file storage for patient photos: an S3-compatible bucket in the EU
 * (facial photos are health data under GDPR, so they stay in the EU). In
 * production this is Neon Object Storage on the production branch
 * (aws-eu-central-1, Frankfurt), which needs path-style addressing.
 *
 *   STORAGE_ENDPOINT, STORAGE_REGION, STORAGE_BUCKET,
 *   STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY
 *
 * The bucket is private. Files are reached only through short-lived presigned
 * URLs, which are handed out after the caller's permission check
 * (src/lib/scans.ts). The image bytes never pass through our server.
 *
 * Never log a key or a presigned URL. Storage errors become a StorageError
 * whose message holds only the error name.
 */

type Driver = { client: S3Client; bucket: string } | null;
let cached: Driver | undefined;

function driver(): Driver {
  if (cached !== undefined) return cached;
  const { STORAGE_ENDPOINT, STORAGE_REGION, STORAGE_BUCKET, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY } = process.env;
  cached = null;
  if (STORAGE_ENDPOINT && STORAGE_REGION && STORAGE_BUCKET && STORAGE_ACCESS_KEY_ID && STORAGE_SECRET_ACCESS_KEY) {
    if (!STORAGE_REGION.startsWith("eu-") || !STORAGE_ENDPOINT.startsWith("https://")) {
      // i18n-ignore -- server log message, never shown to users
      console.error("[storage] refused: photo storage must be an https endpoint in an EU region (STORAGE_REGION eu-…)");
    } else {
      cached = {
        bucket: STORAGE_BUCKET,
        client: new S3Client({
          endpoint: STORAGE_ENDPOINT,
          region: STORAGE_REGION,
          forcePathStyle: true,
          credentials: { accessKeyId: STORAGE_ACCESS_KEY_ID, secretAccessKey: STORAGE_SECRET_ACCESS_KEY },
          // Newer SDKs add CRC checksums to every request by default, which breaks
          // presigned uploads. Only send them where S3 requires them.
          requestChecksumCalculation: "WHEN_REQUIRED",
          responseChecksumValidation: "WHEN_REQUIRED",
        }),
      };
    }
  }
  return cached;
}

export function storageConfigured(): boolean {
  return driver() !== null;
}

/** A storage call failed. The message names the error type only: never the key or a URL. */
export class StorageError extends Error {
  constructor(public readonly code: string) {
    // i18n-ignore -- server log message, never shown to users
    super(`Storage request failed (${code})`);
    this.name = "StorageError";
  }
}

function errName(e: unknown): string {
  const err = e as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  // i18n-ignore -- error code for the server log
  return err?.name || err?.Code || "Unknown";
}

function isNotFound(e: unknown): boolean {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return err?.name === "NoSuchKey" || err?.name === "NotFound" || err?.$metadata?.httpStatusCode === 404;
}

function need(): NonNullable<Driver> {
  const d = driver();
  if (!d) throw new StorageError("NotConfigured");
  return d;
}

async function run<T>(fn: (d: NonNullable<Driver>) => Promise<T>): Promise<T> {
  const d = need();
  try {
    return await fn(d);
  } catch (e) {
    if (e instanceof StorageError) throw e;
    throw new StorageError(errName(e));
  }
}

/**
 * A URL the app can PUT one file to, valid for `expiresIn` seconds. Content-Type
 * and Content-Length are part of the signature. The stored size and real type
 * are checked again when the upload is confirmed (confirmPhoto in scans.ts).
 */
export async function presignPut(key: string, contentType: string, byteSize: number, expiresIn: number): Promise<string> {
  return run((d) =>
    getSignedUrl(d.client, new PutObjectCommand({ Bucket: d.bucket, Key: key, ContentType: contentType, ContentLength: byteSize }), {
      expiresIn,
      signableHeaders: new Set(["content-type", "content-length"]),
    }),
  );
}

/** A URL to view one file, valid for `expiresIn` seconds. */
export async function presignGet(key: string, contentType: string, expiresIn: number): Promise<string> {
  return run((d) =>
    getSignedUrl(
      d.client,
      new GetObjectCommand({
        Bucket: d.bucket,
        Key: key,
        ResponseContentType: contentType,
        ResponseCacheControl: "private, no-store",
      }),
      { expiresIn },
    ),
  );
}

/** The stored file's size, or null when it is not there. */
export async function headObject(key: string): Promise<{ byteSize: number } | null> {
  return run(async (d) => {
    try {
      const res = await d.client.send(new HeadObjectCommand({ Bucket: d.bucket, Key: key }));
      return { byteSize: Number(res.ContentLength ?? 0) };
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  });
}

/** The first `length` bytes of a file (to check what it really is), or null when it is not there. */
export async function readHead(key: string, length: number): Promise<Uint8Array | null> {
  return run(async (d) => {
    try {
      // i18n-ignore -- HTTP Range header value
      const res = await d.client.send(new GetObjectCommand({ Bucket: d.bucket, Key: key, Range: `bytes=0-${length - 1}` }));
      return res.Body ? await res.Body.transformToByteArray() : new Uint8Array();
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  });
}

/** Copies a file inside the bucket. Storage does the copy; nothing is downloaded. */
export async function copyObject(fromKey: string, toKey: string, contentType: string): Promise<void> {
  await run((d) =>
    d.client.send(
      new CopyObjectCommand({
        Bucket: d.bucket,
        Key: toKey,
        CopySource: `${d.bucket}/${fromKey}`,
        ContentType: contentType,
        MetadataDirective: "REPLACE",
      }),
    ),
  );
}

/** Removes files. Missing files are not an error. */
export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await run((d) => Promise.all(keys.map((Key) => d.client.send(new DeleteObjectCommand({ Bucket: d.bucket, Key })))));
}

/** Removes every file whose key starts with `prefix` (which must end in "/"). */
export async function deletePrefix(prefix: string): Promise<void> {
  if (!prefix.endsWith("/") || prefix.length < 3) throw new StorageError("InvalidPrefix");
  await run(async (d) => {
    let token: string | undefined;
    do {
      const page = await d.client.send(new ListObjectsV2Command({ Bucket: d.bucket, Prefix: prefix, ContinuationToken: token }));
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [o.Key] : []));
      await Promise.all(keys.map((Key) => d.client.send(new DeleteObjectCommand({ Bucket: d.bucket, Key }))));
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  });
}
