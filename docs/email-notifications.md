# Email Notification Preferences, Digests, and Reminders

Meeting owners can opt in to summaries, risk alerts and reminders under **Settings > Email Notifications**. To receive email, the owner needs an email address and must enable both email notifications and the relevant category.

## 1. Preferences and database model

[Migration 0011](../drizzle/0011_email_notification_preferences.sql) creates `email_notification_preferences` and adds the nullable timestamp `meetings.reminder_sent_at`. The [Drizzle schema](../src/db/schema.ts) defines both.

A unique index on `user_id` allows one preference row per user. Deleting the user also deletes the row.

| Column | Default | Purpose |
| --- | --- | --- |
| `id` | `nanoid()` in Drizzle | Primary key with no SQL default |
| `user_id` | None | Required reference to `user.id` |
| `enabled` | `false` | Master opt-in for email |
| `meeting_summaries_enabled` | `true` | Completed meeting summaries |
| `risk_alerts_enabled` | `true` | Risk alert or digest emails |
| `upcoming_reminders_enabled` | `true` | Upcoming meeting reminders |
| `digest_only` | `false` | Request digest presentation for risk emails |
| `unsubscribed_at` | `null` | Timestamp of a global unsubscribe or disabling email through Settings |
| `created_at`, `updated_at` | Current time | Preference record timestamps |

Both [tRPC notification procedures](../src/modules/notifications/server/procedures.ts) use the signed-in user's ID.

- `notifications.getEmailPreferences` returns the five boolean defaults and `unsubscribedAt: null` if no row exists. It creates no row.
- `notifications.updateEmailPreferences` requires all five booleans. It inserts or updates the row, sets `updated_at` and records the current time in `unsubscribed_at` when disabling email. Enabling email clears `unsubscribed_at`.

## 2. Email provider and environment configuration

Copy [`env.example`](../env.example) to `.env.local` for development. The first three settings below are read by [src/lib/email.ts](../src/lib/email.ts) but are absent from the template. Keep API keys and signing secrets server-side and out of Git.

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY` | A nonblank key selects Resend in any environment. |
| `EMAIL_FROM` | Defaults to `Integra.AI <notifications@integra.local>`. Set an authorized sender for Resend. |
| `EMAIL_UNSUBSCRIBE_SECRET` | Optional dedicated secret for signing unsubscribe tokens. |
| `BETTER_AUTH_SECRET` | Used for signing if the dedicated secret is missing or blank. |
| `NEXT_PUBLIC_APP_URL` | Public application origin used for meeting and unsubscribe links. |
| `BETTER_AUTH_URL` | Used only if `NEXT_PUBLIC_APP_URL` is unset. An empty or missing resolved URL defaults to `http://localhost:3000`. |

Without a Resend key, `sendEmail` returns `ok: false` in production. Elsewhere it simulates success and logs the sender, recipient, subject and up to 200 characters of text. The preview redacts matching Stream URLs but can still contain meeting content.

Production requires at least one signing secret. Without one, signing and signature verification throw. Other environments have a development fallback. Changing the effective secret invalidates existing links.

## 3. Notification workflows

The [Inngest route](../src/app/api/inngest/route.ts) registers the [Inngest functions](../src/inngest/functions.ts). Summary and risk emails run during `meetings/processing`. Both steps catch exceptions and report failed sends without rolling back saved data or requesting a retry.

### Completed meeting summaries

`meetingsProcessing` saves the summary only when it can change the meeting from `processing` to `completed`. If the update succeeds, the workflow runs the completion webhook step. Then `send-summary-email-notification` checks the owner's preferences and email address.

When the owner enables redaction of personally identifiable information (PII), the workflow redacts the summary before building the email. `buildMeetingSummaryEmail` includes up to 420 characters of the summary, an ellipsis if truncated and a meeting link.

### Risk alerts and digest mode

After inserting new risks, the workflow [evaluates alerts](../src/modules/meetings/server/risk-detection.ts) using `risk_alert_preferences`. Both `enabled` and `inAppEnabled` must be true. Open findings must pass the [severity, confidence and category filters](risk-and-blocker-detection.md#alert-preferences).

Two preferences map to `digestOnly` in the application.

- `risk_alert_preferences.digest_only` determines which findings to evaluate. Digest mode considers all open risks for that meeting and owner. Otherwise, only newly inserted risks are evaluated.
- `email_notification_preferences.digest_only` changes only the risk email's subject and introduction. If either digest setting is on, the email uses the digest format. There is no daily batch, and neither setting suppresses summaries or reminders.

Inserting an alert or updating an unacknowledged alert in digest mode sets `alertCreated: true`. A duplicate skips the email step. `send-risk-email-notification` checks email preferences and loads the meeting's most recently created alert. It sends only if the alert's highest severity is `high` or `critical`. Both formats include the finding count, severity and up to 600 characters of the alert summary before any ellipsis.

### Upcoming meeting reminders

Every five minutes (`*/5 * * * *`), `meetings/upcoming-reminders` selects up to 100 `upcoming` meetings with reminders enabled, a null `reminder_sent_at` and a scheduled start from now through 15 minutes ahead. The window includes both endpoints.

For each valid start time and recipient, the workflow rechecks preferences. It sets `reminder_sent_at` only if the meeting is still upcoming, its start time is unchanged and the marker is still null. Only the run that claims the meeting sends the reminder, which includes the ISO start time and a meeting link.

The marker records a claim. A successful console simulation leaves it set, as does [rescheduling](../src/lib/update-fields.ts). If `sendEmail` returns `ok: false`, the workflow clears the marker so a later run can try again while the meeting is eligible. An exception after claiming can leave the marker set even though the function allows one retry.

## 4. Unsubscribe flow and security

Each email includes a category-specific link and the `List-Unsubscribe` and `List-Unsubscribe-Post` headers for one-click clients. Templates link to the application and redact matching Stream media URLs from excerpts.

The [route](../src/app/api/notifications/unsubscribe/route.ts) passes the `token` query parameter to the [unsubscribe handlers](../src/modules/notifications/server/unsubscribe.ts). No signed-in session is required.

The token contains a base64url-encoded JSON payload (`uid`, `scope` and the expiry `exp` in Unix milliseconds) and an HMAC-SHA256 signature. The verifier checks signature lengths before calling `crypto.timingSafeEqual`, then validates the user ID, scope and expiry. The signature protects integrity while the payload remains readable. Keep links private because anyone with a valid link can reuse it until it expires (30 days by default) or the signing secret changes.

| Request | What happens |
| --- | --- |
| `GET /api/notifications/unsubscribe?token=...` | Verifies the token and renders a confirmation form for the signed scope. GET is strictly read-only so email scanners following links cannot unsubscribe users. |
| `POST /api/notifications/unsubscribe?token=...` | Independently verifies the token and applies its user ID and scope, ignoring the request body. Success returns HTML if `Accept` contains `text/html`, otherwise JSON with `unsubscribed: true` and the scope. |

The form submits a POST to the same URL. A one-click client can POST directly. Missing, invalid or expired tokens return HTTP 400 with HTML for GET and JSON for POST.

For an existing row, POST changes only the fields listed below and `updated_at`.

| Scope | Preference changes |
| --- | --- |
| `summary` | `meeting_summaries_enabled = false` |
| `risk` | `risk_alerts_enabled = false` |
| `reminder` | `upcoming_reminders_enabled = false` |
| `all` | `enabled = false`, `unsubscribed_at = now` |

If no row exists, `all` creates one with email disabled, `unsubscribed_at` set and all category switches on. A category unsubscribe creates a row with email enabled and only that category off.

## 5. Local verification

With dependencies installed, run these checks from the repository root.

```bash
npm test
npx tsc --noEmit
npm run lint
```

The [email tests](../src/lib/__tests__/email.test.ts) cover templates, token verification and a mocked Resend request. The [unsubscribe tests](../src/modules/notifications/server/__tests__/unsubscribe.test.ts) exercise the confirmation form and POST with an injected store.

To check the workflows with [local Inngest](inngest-workflows.md#local-development-and-debugging), use a development database and synthetic data. Leave `RESEND_API_KEY` unset in development. Enable reminders, schedule a meeting ten minutes ahead and check that overlapping runs produce only one console preview. With a valid test link, check that GET leaves preferences unchanged and POST updates the signed scope.
