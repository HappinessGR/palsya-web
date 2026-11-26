# Palsya scan API

For the developer of the Palsya mobile app. It covers taking, uploading, viewing and deleting guided face scans. Signing in and `GET /api/me` are in [mobile-api.md](mobile-api.md).

## The basics

- Base address: `https://palsya.up.railway.app`
- Every call to the Palsya API sends the Clerk session token: `Authorization: Bearer <session token>`. Take a fresh one from the Clerk SDK (`getToken()`) before each call.
- Calls **to the storage URLs** that the API hands out (`uploadUrl`, photo `url`) do **not** get the `Authorization` header. The signed URL is the permission.
- Request and response bodies are JSON. Dates are ISO 8601 in UTC.
- Photos are health data. Don't log upload or view URLs, don't put them in crash reports or analytics, and don't keep them: they expire after 5 minutes anyway.

## What a scan is

A scan is a set of nine photos, one per expression, taken in this order:

| # | Step | Expression |
|---|---|---|
| 1 | `rest` | Neutral face, eyes open |
| 2 | `brow` | Eyebrows raised |
| 3 | `eyes` | Eyes closed without effort |
| 4 | `eyes_down` | Look down first, then close the eyes |
| 5 | `smile` | Smile with the mouth closed |
| 6 | `smile_open` | Open smile |
| 7 | `pucker` | Lips puckered, as if to whistle |
| 8 | `lower_lip` | Mouth corners pulled down, or lower teeth shown |
| 9 | `nose` | Nose wrinkled |

A scan starts as a `draft`. When all nine photos are in, the app completes it. A completed scan can't be changed, only deleted.

Photos must be **JPEG, PNG or HEIC**, at most **10 MB** (10,485,760 bytes). The server checks the file's real contents, not just its name or declared type.

> **Size:** please shrink each photo before upload: a JPEG about **1600 px on the long side**, quality around 80, is usually 300–500 KB. That is plenty for a clinician to compare expressions, makes uploads quicker on mobile data, and keeps storage small. Full-size phone photos (often 3–5 MB) work too, up to the 10 MB limit.

> **HEIC:** clinicians view scans in a web browser, and only Safari shows HEIC. Please send JPEG unless there's a strong reason not to (on iOS, ask the camera or image picker for JPEG, or convert before upload).

## Who can do what

| | Patient (own scans) | Assigned clinician | Admin | Anyone else |
|---|---|---|---|---|
| Start, upload, complete | yes | no (403) | no (403) | 404 |
| View | yes, drafts too | completed scans only | completed scans only | 404 |
| Delete | yes | no (403) | no (403) | 404 |

A patient needs a **paid plan** to start a scan and to upload: the free trial doesn't include scans (`"scans"` in `patient.entitlements.features` in `GET /api/me`). Without it, `POST /api/scans` and `POST /api/scans/upload-url` return `403 plan_required`. Viewing and deleting existing scans always work.

A patient needs **photo consent** (`patient.photoConsent` in `GET /api/me`) to start a scan and to upload. Consent is given during onboarding on the website. The API does not record it.

Each time a clinician or admin is given view links, it is recorded in the audit log.

## Upload flow

The photo goes straight from the phone to private storage (an S3-compatible bucket in Frankfurt, EU). It never passes through the Palsya server.

```
1. POST /api/scans                         → { scan }          start a draft scan (once per scan)
   for each of the nine steps:
2.   POST /api/scans/upload-url            → { upload }        get a signed upload URL
3.   PUT  <upload.uploadUrl>  (file bytes)                     upload straight to storage
4.   POST /api/scans/{id}/photos           → { scan }          confirm the upload
5. POST /api/scans/{id}/complete           → { scan }          finish
```

If step 3 or 4 fails, start again at step 2 for that photo. An upload URL can be used once and expires after 5 minutes. Uploads that are never confirmed are deleted automatically within a day.

## Endpoints

### `POST /api/scans` — start a scan (patient)

Body (optional, may be empty):

```json
{ "takenAt": "2026-11-24T09:15:00Z", "source": "mobile" }
```

- `takenAt`: when the photos were taken. Defaults to now. It can't be in the future (5 minutes of clock drift is allowed) or more than 7 days old.
- `source`: `mobile` (default) or `web`.

Response `201`:

```json
{
  "scan": {
    "id": "5f0c2a7e-6c1b-4d0e-9a51-2f8d7c3b1e44",
    "status": "draft",
    "source": "mobile",
    "takenAt": "2026-11-24T09:15:00.000Z",
    "completedAt": null,
    "createdAt": "2026-11-24T09:15:02.311Z",
    "photos": []
  }
}
```

A patient can have at most 3 unfinished scans (`409 too_many_drafts`). Unfinished scans are deleted, files included, after 24 hours.

### `POST /api/scans/upload-url` — get an upload URL (patient)

Body:

```json
{
  "scanId": "5f0c2a7e-6c1b-4d0e-9a51-2f8d7c3b1e44",
  "step": "rest",
  "contentType": "image/jpeg",
  "byteSize": 482113
}
```

- `contentType`: `image/jpeg`, `image/png` or `image/heic`.
- `byteSize`: the exact size of the file in bytes.

Response `200`:

```json
{
  "upload": {
    "uploadUrl": "https://<storage-host>/<bucket>/pending/…?X-Amz-Algorithm=…&X-Amz-Signature=…",
    "method": "PUT",
    "headers": { "Content-Type": "image/jpeg" },
    "uploadKey": "pending/7c1e…/5f0c…/rest-9f2c…e1.jpg",
    "expiresAt": "2026-11-24T09:20:02.000Z"
  }
}
```

Treat `uploadUrl` as opaque: use it exactly as given and don't build or change it.

### `PUT <uploadUrl>` — upload the file (straight to storage)

- Method `PUT`, body = the raw file bytes (not JSON, not a multipart form).
- Send exactly the headers in `upload.headers`, so `Content-Type` must match what you declared. `Content-Length` must equal `byteSize`. HTTP clients set it automatically from the body.
- **No** `Authorization` header.
- Success is `200` with an empty body. A wrong type, a different size or an expired URL gets a `403` (sometimes `400`) XML error from storage. Ask for a new URL and try again.

```bash
curl -X PUT "$UPLOAD_URL" \
  -H "Content-Type: image/jpeg" \
  --data-binary @rest.jpg
```

### `POST /api/scans/{id}/photos` — confirm the upload (patient)

Body:

```json
{ "uploadKey": "pending/7c1e…/5f0c…/rest-9f2c…e1.jpg" }
```

The server checks the stored file's size and real type, then adds it to the scan. Confirming a step that already has a photo replaces it, and the old file is deleted.

If the file is not a real JPEG, PNG or HEIC, or it doesn't match the declared type, it is deleted and you get `415 invalid_image`.

Response `200`: `{ "scan": … }` with the updated photo list (see [The scan object](#the-scan-object)).

### `POST /api/scans/{id}/complete` — finish the scan (patient)

No body. All nine photos must be there (`409 incomplete` otherwise). Response `200`: `{ "scan": … }` with `"status": "complete"`.

### `GET /api/scans` — the patient's own scans (patient)

Newest first, drafts included, up to 200. Response `200`:

```json
{ "scans": [ { "id": "…", "status": "complete", "photos": [ … ] } ] }
```

### `GET /api/scans/{id}` — one scan

For the patient who owns it, the assigned clinician or an admin. Response `200`: `{ "scan": … }`.

### `GET /api/patients/{profileId}/scans` — a patient's scans (clinician, admin)

Completed scans, newest first. `profileId` is the patient profile id (the `id` in `GET /api/clinician/patients`). Response `200`: `{ "scans": [ … ] }`.

### `DELETE /api/scans/{id}` — delete a scan (patient)

Deletes the scan permanently: every photo file in storage first, then the database records. This can't be undone, so ask the patient to confirm in the app. Response `204` with no body.

If storage can't be reached you get `503 storage_unavailable` and **nothing is deleted**. Try again later.

## The scan object

```json
{
  "id": "5f0c2a7e-6c1b-4d0e-9a51-2f8d7c3b1e44",
  "status": "complete",
  "source": "mobile",
  "takenAt": "2026-11-24T09:15:00.000Z",
  "completedAt": "2026-11-24T09:16:40.120Z",
  "createdAt": "2026-11-24T09:15:02.311Z",
  "photos": [
    {
      "step": "rest",
      "contentType": "image/jpeg",
      "byteSize": 482113,
      "url": "https://<storage-host>/<bucket>/scans/…?X-Amz-Signature=…",
      "urlExpiresAt": "2026-11-24T09:21:02.000Z"
    }
  ]
}
```

- `photos` is in step order and only lists steps that have a photo.
- `url` is a signed link to the image, valid for **5 minutes** (`urlExpiresAt`). Load it with a plain `GET` and no `Authorization` header. When it has expired, fetch the scan or list again for fresh links.
- The image is sent with `Cache-Control: private, no-store`. If the app caches photos, keep them in the app's private storage only, never in the photo gallery or shared folders.

## Errors

Palsya API errors are `{ "error": "<code>" }`:

| Status | Code | Meaning |
|---|---|---|
| 400 | `invalid_body` | The JSON is malformed, a field is missing or wrong, `takenAt` is out of range, or `uploadKey` doesn't belong to this scan |
| 400 | `invalid_step` | `step` is not one of the nine steps in [What a scan is](#what-a-scan-is) |
| 401 | `not_signed_in` | No valid session token |
| 403 | `forbidden` | Signed in, but this role can't do it (for example a clinician uploading), or the account is suspended |
| 403 | `consent_required` | The patient hasn't given photo consent, or has withdrawn it |
| 403 | `plan_required` | The patient's plan doesn't include scans (the free trial). Show the feature as locked. |
| 404 | `not_found` | The scan doesn't exist or isn't yours. It's the same answer either way. |
| 409 | `not_draft` | The scan is already complete |
| 409 | `incomplete` | Completing with fewer than nine photos |
| 409 | `too_many_drafts` | Already 3 unfinished scans |
| 409 | `upload_not_found` | Confirming before the file was uploaded, or after the upload expired. Get a new upload URL. |
| 413 | `too_large` | The file is over 10 MB |
| 415 | `invalid_image` | Not a JPEG, PNG or HEIC, or the contents don't match the declared type |
| 503 | `storage_not_configured` | Photo storage isn't switched on for this server |
| 503 | `storage_unavailable` | Storage couldn't be reached. Try again later. |

Errors from the storage URLs themselves (the `PUT` and photo `GET`) come from the storage service as XML, usually `403` (expired or tampered URL, wrong type or size) or `404` (the photo was deleted).

## Changes from the first version

- Photo storage moved to another S3-compatible service. Nothing changes for the app: keep using `uploadUrl` and photo `url` exactly as given, whatever their host.

- A scan now has **nine** photos instead of four. The new steps are `eyes_down`, `smile_open`, `pucker`, `lower_lip` and `nose`, and `eyes` now comes before `smile` (see the table in [What a scan is](#what-a-scan-is)). Completing needs all nine. Older completed scans keep their four photos; `photos` only lists the steps that have one.

- Photos are no longer sent to `PUT /api/scans/{id}/photos/{step}`, and are no longer read from `GET /api/scans/{id}/photos/{step}`. Both routes are gone. Use the upload flow above and the signed `url` on each photo.
- Maximum size is now 10 MB (was 8 MB). HEIC is accepted and WebP no longer is.
