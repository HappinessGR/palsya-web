# Palsya mobile API

For the developer of the Palsya mobile app. It covers signing users in and `GET /api/me`. Face scans are in [scan-api.md](scan-api.md).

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
- Errors are `{ "error": "<code>" }`. The general ones:

| Status | Meaning |
|---|---|
| 400 | The request is malformed (`invalid_body`) |
| 401 | No valid session token (`not_signed_in`) |
| 403 | Signed in but not allowed (`forbidden`) |
| 404 | Not found, or not yours (`not_found`) |

The scan endpoints have more; see [scan-api.md](scan-api.md#errors).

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
    "billing": {
      "status": "trialing",
      "trialEnd": "2026-12-01T09:00:00.000Z",
      "currentPeriodEnd": "2026-12-01T09:00:00.000Z",
      "planId": "guided",
      "cancelAtPeriodEnd": false,
      "card": null
    },
    "entitlements": {
      "tier": "trial",
      "features": ["sessions", "library", "report"],
      "consults": { "included": 0, "used": 0, "remaining": 0 }
    }
  }
}
```

- `role` is `patient`, `clinician` or `admin`. `patient` is `null` for clinicians and admins.
- `phase` is the programme stage (1 to 3), or `null` until the onboarding assessment is done.
- `photoConsent` must be `true` before scans can be uploaded. The consent is given during onboarding on the website; the API does not record it yet.
- `billing.status` is `none` for a patient who has never started a trial. `POST /api/billing/start-trial` starts the free trial; `GET /api/billing/status` returns this same block.
- `billing.card` is `null` until the patient adds a card (on the website: Settings → Subscription), then `{ "brand": "visa", "last4": "4242" }`. A trial with no card when it ends is cancelled, not charged. `planId` is `app`, `guided` or `supported` (`null` if the price is not one of ours). `cancelAtPeriodEnd` is `true` once the patient has cancelled; access continues until `currentPeriodEnd`.
- `entitlements` says what the patient's plan includes. Show anything not in `features` greyed out with a lock, and send the patient to the website (Settings → Subscription) to start their plan.
  - `tier`: `trial` (the free 7-day trial), `paid` (the plan has started) or `none`.
  - `features`: `sessions` (daily session, exercises, routine, taping), `library`, `report`, `scans` (taking face scans), `progress` (progress, timeline, milestones, log), `consults` (booking calls). The trial includes `sessions`, `library` and `report`; a paid plan includes all of them.
  - `consults`: calls included in the current billing period (`app` 0, `guided` 2, `supported` 6), how many are booked, and how many are left. Declined and cancelled calls don't count.
  - The server enforces this too: starting a scan or getting an upload URL without `scans` returns `403 { "error": "plan_required" }`.
- A suspended account gets 403.

## Scans

Uploading, viewing and deleting face scans is described in [scan-api.md](scan-api.md). Photos are uploaded straight to private storage through short-lived signed URLs.

## Not available yet

- Recording or withdrawing photo consent through the API.
- Measurements or scores from the photos.
- The optional "keep my photos" consent is recorded but nothing acts on it yet.
- Push notifications.
