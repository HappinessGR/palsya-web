# Palsya mobile API

For the developer of the Palsya mobile app. It covers signing users in and uploading guided face scans.

## What you need

| | Value |
|---|---|
| API base address | `https://palsya.up.railway.app` |
| Clerk publishable key | `pk_test_c291bmQtZG9scGhpbi01NDc5LmNsZXJrLmFjY291bnRzLmRldiQ` |

The publishable key is made to be shipped inside an app. You will never need, and must never be given, the Clerk secret key (`sk_...`), the database address or the Stripe keys.

**This is a development key.** It is right for building and testing. Before the app goes to the stores it is replaced by the production key (`pk_live_...`), which has its own, separate user list.

## Signing in

Palsya uses [Clerk](https://clerk.com/docs) for accounts. There is no Palsya login endpoint and the app never sends a password to the Palsya API.

1. Add Clerk's SDK for your platform (Expo / React Native, iOS, Android or Flutter) and configure it with the publishable key above.
2. Sign the user in with the SDK. Accounts that already exist on the website work with the same email and password. Sign-in methods switched on: email + password, Google, Apple. A new device may be asked for an emailed code.
3. Ask the SDK for the session token (`getToken()`) before each request and send it as a header:

```
Authorization: Bearer <session token>
```

Session tokens live for about a minute. Always take a fresh one from the SDK; do not store one.

Signing up in the app works the same way. The first API call from a new account creates its Palsya record as a **patient**. Clinician and admin accounts are only created by an admin's invitation. The role is decided on the server and cannot be set from the app.

Test accounts in the development instance use addresses ending `+clerk_test@example.com`; if Clerk asks for an email code, it is `424242`.

## General rules

- Responses are JSON unless stated. Dates are ISO 8601 in UTC.
- Errors are `{ "error": "<code>" }` with one of these statuses:

| Status | Meaning |
|---|---|
| 400 | The request is malformed (`invalid_body`, `invalid_step`) |
| 401 | No valid session token (`not_signed_in`) |
| 403 | Signed in but not allowed (`forbidden`, `consent_required`) |
| 404 | Not found, or not yours (`not_found`) |
| 409 | Not possible in the current state (`not_draft`, `incomplete`, `too_many_drafts`) |
| 413 | Photo larger than 8 MB (`too_large`) |
| 415 | The file is not a JPEG, PNG or WebP image (`invalid_image`) |
| 503 | Photo storage is not switched on yet (`storage_not_configured`) |

## Who am I

### `GET /api/me`

Call it straight after sign-in.

```json
{
  "id": "0b0a…",
  "fullName": "Ana Silva",
  "email": "ana@example.com",
  "role": "patient",
  "patient": {
    "profileId": "7c1e…",
    "phase": 2,
    "hasClinician": true,
    "photoConsent": true,
    "billing": { "status": "trialing", "trialEnd": "2026-12-01T09:00:00.000Z", "currentPeriodEnd": null }
  }
}
```

- `role` is `patient`, `clinician` or `admin`. `patient` is `null` for clinicians and admins.
- `phase` is the programme stage (1 to 5), or `null` until the onboarding assessment is done.
- `photoConsent` must be `true` before scans can be uploaded. The consent is given during onboarding on the website; the API does not record it yet.
- `billing.status` is `none` for a patient who has never started a trial. `POST /api/billing/start-trial` starts the free trial; `GET /api/billing/status` returns this same block.
- A suspended account gets 403.

## Scans

A scan is a set of four photos, one per expression. The steps, in order:

| Step | Expression |
|---|---|
| `rest` | Face at rest |
| `brow` | Eyebrows raised |
| `smile` | Smile |
| `eyes` | Eyes closed |

The flow: start a scan, upload the four photos, complete it.

A scan object:

```json
{
  "id": "5f0c…",
  "status": "draft",
  "source": "mobile",
  "takenAt": "2026-11-16T14:02:11.000Z",
  "completedAt": null,
  "createdAt": "2026-11-16T14:02:12.412Z",
  "photos": [
    { "step": "rest", "contentType": "image/jpeg", "byteSize": 482113, "url": "/api/scans/5f0c…/photos/rest" }
  ]
}
```

`photos[].url` is relative to the API base address and needs the `Authorization` header like every other call. There are no public image links.

### `POST /api/scans` (patient)

Starts a draft scan. Body is optional JSON:

```json
{ "takenAt": "2026-11-16T14:02:11Z", "source": "mobile" }
```

`takenAt` defaults to now; it may not be in the future or more than 7 days old. Returns `201 { "scan": … }`.

A patient can have at most 3 unfinished scans (`too_many_drafts`). Unfinished scans are removed after 24 hours.

### `PUT /api/scans/{id}/photos/{step}` (patient)

Uploads one photo. **The request body is the image file itself** (not JSON, not a multipart form).

- JPEG, PNG or WebP, at most 8 MB. The type is detected from the file contents.
- Uploading the same step again replaces the photo, while the scan is a draft.
- Returns `200 { "scan": … }` with the updated photo list.

```
curl -X PUT "$BASE/api/scans/$SCAN_ID/photos/rest" \
  -H "Authorization: Bearer $TOKEN" \
  --data-binary @rest.jpg
```

### `POST /api/scans/{id}/complete` (patient)

Finishes the scan. All four photos must be there (`incomplete` otherwise). A completed scan cannot be changed, only deleted. Returns `200 { "scan": … }`.

### `GET /api/scans` (patient)

The patient's own scans, newest first, drafts included: `{ "scans": [ … ] }`.

### `GET /api/scans/{id}`

One scan: `{ "scan": … }`.

### `GET /api/scans/{id}/photos/{step}`

The image itself, with its `Content-Type`. It is sent with `Cache-Control: private, no-store`; if the app caches it, keep it in the app's private storage.

### `DELETE /api/scans/{id}` (patient)

Deletes the scan and its photos. Returns `204` with no body.

### `GET /api/patients/{profileId}/scans` (clinician, admin)

A patient's completed scans, newest first. `profileId` is the patient profile id (the `id` in `GET /api/clinician/patients`).

### Who can see a scan

- The patient who owns it: everything, including drafts.
- The clinician assigned to that patient, and admins: completed scans only. Each photo they open is recorded in the audit log.
- Everyone else gets 404.

## Not available yet

- Recording or withdrawing photo consent through the API.
- Measurements or scores from the photos.
- The optional "keep my photos" consent is recorded but nothing acts on it yet.
- Push notifications.
