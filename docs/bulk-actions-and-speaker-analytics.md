# Bulk Meeting Actions and Speaker Talk-Time Analytics

This guide documents two post-meeting and meeting-management capabilities:

1. **Bulk meeting selection and policy-enforced batch cancel/delete** (`#343`)
2. **Speaker talk-time breakdown and participation analytics** (`#351`)

---

## Bulk Meeting Selection and Batch Cancel/Delete (`#343`)

Users can select multiple meetings from the meetings list view and run batch cancellation or permanent deletion with explicit safeguards and per-item outcome reporting.

### Source Files

| File | Responsibility |
| --- | --- |
| `src/modules/meetings/schemas.ts` | Defines `MAX_BULK_MEETING_IDS`, `bulkCancelMeetingsSchema`, and `bulkDeleteMeetingsSchema`. |
| `src/modules/meetings/utils/bulk-selection.ts` | Client-safe helpers: `extractSelectedIds`, `countUpcomingSelected`, `reconcileRowSelectionAfterBatch`, `isBulkBarVisible`, `getSelectionResetKey`, and `formatBulkSummaryMessage`. |
| `src/modules/meetings/server/bulk-actions.ts` | Core batch orchestration: `normalizeBatchMeetingIds`, `bulkCancelMeetings`, and `bulkDeleteMeetings`. |
| `src/modules/meetings/server/procedures.ts` | Exposes `meetings.bulkCancel` and `meetings.bulkDelete` protected tRPC mutations. |
| `src/modules/meetings/ui/views/meetings-view.tsx` | Renders the selection bar, enforces the batch cap, and reconciles selection after completion. |
| `src/modules/meetings/server/__tests__/bulk-actions.test.ts` | Unit tests covering batch limits, confirmation checks, policy blocks, and selection reset keys. |

### Batch Size Limit and Input Validation

- **`MAX_BULK_MEETING_IDS = 25`**: Both `bulkCancelMeetingsSchema` and `bulkDeleteMeetingsSchema` cap `ids` at 25 items per batch (minimum 1 non-empty trimmed ID).
- **Deduplication**: `normalizeBatchMeetingIds` trims and deduplicates incoming IDs, tracking `requestedCount`, `uniqueCount`, and `duplicateCount`. Both `bulkCancelMeetings` and `bulkDeleteMeetings` also enforce `uniqueIds.length <= MAX_BULK_MEETING_IDS` on the server.
- **Explicit deletion confirmation**: `bulkDeleteMeetingsSchema` requires `confirmPermanentDelete: z.literal(true)` (with an optional `reason` string up to 500 characters). `bulkDeleteMeetings` also checks `input.confirmPermanentDelete !== true` at runtime so callers cannot bypass confirmation.

### Selection Reset and Reconciliation

- **`getSelectionResetKey(filters)`** serializes `[search, status, agentId, from, to, page]` as JSON so any filter or pagination change automatically resets the active row selection, preventing accidental actions on hidden rows.
- **`reconcileRowSelectionAfterBatch(currentSelection, result)`** clears selection completely when `skippedCount === 0 && failedCount === 0`. If any items were skipped or failed, it removes only `success` and `not_found` items while keeping blocked/failed meetings selected so the user can review them.

### Policy Enforcement & Per-Item Outcomes

- **`meetings.bulkCancel`** cancels only `upcoming` meetings owned by the caller; other statuses are skipped with code `not_upcoming`.
- **`meetings.bulkDelete`** routes every deletion strictly through `requestManualMeetingDeletion` (`src/modules/retention/server/manual-deletion-service.ts`). This preserves all single-meeting deletion invariants:
  - Ownership verification (`not_found` for missing or unauthorized IDs).
  - Legal hold blocking (`legal_hold`).
  - Export-before-delete policy enforcement (`export_required`).
  - Active deletion conflict detection (`conflict`).
  - Explicit confirmation enforcement (`confirmation_required`).
  - Partial failure handling (`partial_failure`).
- Both mutations return a `BulkActionResult` containing counts (`requestedCount`, `uniqueCount`, `duplicateCount`, `successCount`, `skippedCount`, `failedCount`) and per-item `items` (`{ meetingId, meetingName, outcome, code, reason }`).

---

## Speaker Talk-Time Analytics (`#351`)

Completed meetings with timestamped speaker-diarized transcripts display per-speaker participation metrics and a horizontal Recharts breakdown chart inside `CompletedState`.

### Source Files

| File | Responsibility |
| --- | --- |
| `src/modules/meetings/utils/speaker-analytics.ts` | Pure helpers `computeSpeakerAnalytics`, `formatTalkDuration`, and `UNKNOWN_SPEAKER_ID`. |
| `src/modules/meetings/utils/__tests__/speaker-analytics.test.ts` | Unit tests for totals, rounding, invalid timestamps, zero-duration segments, blank speaker IDs, tie-breaking, and duration formatting. |
| `src/modules/meetings/server/procedures.ts` | Exposes `meetings.getSpeakerAnalytics` protected tRPC query. |
| `src/modules/meetings/ui/components/completed-state.tsx` | Queries `meetings.getSpeakerAnalytics` and renders the responsive breakdown chart and speaker list. |

### Procedure API: `meetings.getSpeakerAnalytics`

- **Input**: `{ id: string }` (meeting ID).
- **Output**:

```ts
{
  totalTalkTimeMs: number;
  totalTurns: number;
  speakers: Array<{
    speakerId: string;
    name: string;
    image: string;
    totalDurationMs: number;
    turnCount: number;
    longestMonologueMs: number;
    percentage: number; // rounded to 1 decimal place
  }>;
}
```

- **Metric computation**: `computeSpeakerAnalytics` skips segments with non-finite, negative, or reversed timestamps (`stop_ts < start_ts`), groups missing/blank `speaker_id` values under `UNKNOWN_SPEAKER_ID` (`"unknown"`), safely returns `0%` when `totalTalkTimeMs === 0`, and sorts speakers by `totalDurationMs` descending, then `turnCount` descending, then `speakerId` ascending.
- **Speaker resolution**: Non-unknown `speakerId` values are resolved against both `user` and `agents` tables, falling back to `"Unknown"` with an initials avatar when no record matches.

### Access Policy & Audit Logging

`meetings.getSpeakerAnalytics` follows the same media-access boundary as transcript retrieval:

1. Loads the meeting joined with `meetingAccessPolicies`.
2. Missing meetings and meetings owned by another user record a denied audit event via `recordMediaAccessEvent` (`assetType: "transcript"`, `action: "transcript_view"`) and throw `TRPCError({ code: "NOT_FOUND" })`.
3. Calls `evaluateMediaAccess({ actorUserId, meeting, policy, asset: "transcript" })` to enforce revocation (`revokedAt`) and `allowTranscript`.
4. Denied requests record a `denied` audit event with `evaluation.reason`:
   - **`asset_missing`**: Returns the empty analytics shape (`{ totalTalkTimeMs: 0, totalTurns: 0, speakers: [] }`) instead of throwing.
   - **All other denials** (e.g., revoked or `allowTranscript: false`): Throws `toMediaTRPCError(evaluation)` (`FORBIDDEN`).
5. Allowed requests record an `allowed` audit event before fetching and parsing the transcript.

### Empty Transcript & UI Behavior

- If parsing throws `TranscriptError` with `code === "EMPTY"`, `meetings.getSpeakerAnalytics` returns `{ totalTalkTimeMs: 0, totalTurns: 0, speakers: [] }`.
- In `CompletedState`, the query is disabled whenever `!data.hasTranscript`, `data.transcriptPurgedAt` is set, `data.mediaPolicy?.revokedAt` is set, or `data.mediaPolicy?.allowTranscript === false`, ensuring talk-time data is never requested or displayed when transcript access is revoked or purged.
