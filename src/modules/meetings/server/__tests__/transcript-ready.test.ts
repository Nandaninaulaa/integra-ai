import assert from "node:assert/strict";
import { test } from "node:test";

import {
  handleTranscriptReady,
  type TranscriptReadyMeetingRecord,
  type TranscriptReadyStore,
} from "../transcript-ready";
import {
  SUMMARY_FAILURE_MESSAGE,
  TRANSCRIPT_TIMEOUT_MESSAGE,
} from "../../utils/summary-processing";
import {
  applyRetentionGuardedMediaWebhookWithDeps,
  type WebhookRetentionSnapshot,
} from "../../../retention/server/webhook-guard-logic";

function createInMemoryStore(initial: TranscriptReadyMeetingRecord[]) {
  const rows = new Map(initial.map((row) => [row.id, { ...row }]));

  const store: TranscriptReadyStore = {
    async findMeeting(meetingId) {
      const row = rows.get(meetingId);
      return row ? { ...row } : null;
    },
    async claimForProcessing({
      meetingId,
      fromStatus,
      expectedSummary,
      transcriptUrl,
      now,
    }) {
      const row = rows.get(meetingId);
      if (!row || row.status !== fromStatus) return null;
      if (fromStatus === "processing" && row.transcriptUrl && row.transcriptUrl.trim() !== "") {
        return null;
      }
      if (expectedSummary !== undefined && row.summary !== expectedSummary) {
        return null;
      }
      row.status = "processing";
      row.transcriptUrl = transcriptUrl;
      if (fromStatus === "cancelled") {
        row.summary = null;
      }
      if (fromStatus === "active") {
        row.endedAt = now;
      }
      return { id: row.id };
    },
    async markDispatchFailed({ meetingId, transcriptUrl }) {
      const row = rows.get(meetingId);
      if (!row || row.status !== "processing" || row.transcriptUrl !== transcriptUrl) {
        return;
      }
      row.status = "cancelled";
      row.summary = SUMMARY_FAILURE_MESSAGE;
    },
  };

  return { store, rows };
}

test("normal path: processing meeting stores transcriptUrl and dispatches summary", async () => {
  const { store, rows } = createInMemoryStore([
    {
      id: "m-normal",
      status: "processing",
      summary: null,
      transcriptUrl: null,
      endedAt: new Date("2026-12-28T09:00:00Z"),
    },
  ]);
  const dispatched: Array<{ meetingId: string; transcriptUrl: string }> = [];

  const result = await handleTranscriptReady(
    store,
    async (meetingId, transcriptUrl) => {
      dispatched.push({ meetingId, transcriptUrl });
    },
    { meetingId: "m-normal", transcriptUrl: "https://stream.example/t1.jsonl" }
  );

  assert.deepEqual(result, { outcome: "dispatched", meetingId: "m-normal" });
  assert.equal(dispatched.length, 1);
  assert.equal(rows.get("m-normal")?.status, "processing");
  assert.equal(rows.get("m-normal")?.transcriptUrl, "https://stream.example/t1.jsonl");
});

test("late transcript path: timed-out meeting recovers from cancelled to processing and dispatches", async () => {
  const { store, rows } = createInMemoryStore([
    {
      id: "m-late",
      status: "cancelled",
      summary: TRANSCRIPT_TIMEOUT_MESSAGE,
      transcriptUrl: null,
      endedAt: new Date("2026-12-28T08:00:00Z"),
    },
  ]);
  const dispatched: Array<{ meetingId: string; transcriptUrl: string }> = [];

  const result = await handleTranscriptReady(
    store,
    async (meetingId, transcriptUrl) => {
      dispatched.push({ meetingId, transcriptUrl });
    },
    { meetingId: "m-late", transcriptUrl: "https://stream.example/late.jsonl" }
  );

  assert.deepEqual(result, { outcome: "dispatched", meetingId: "m-late" });
  assert.equal(dispatched.length, 1);
  assert.equal(rows.get("m-late")?.status, "processing");
  assert.equal(rows.get("m-late")?.summary, null);
  assert.equal(rows.get("m-late")?.transcriptUrl, "https://stream.example/late.jsonl");
});

test("guarded status check: manual cancellation and completed meetings are ignored", async () => {
  const { store, rows } = createInMemoryStore([
    {
      id: "m-manual-cancel",
      status: "cancelled",
      summary: null,
      transcriptUrl: null,
      endedAt: null,
    },
    {
      id: "m-summary-failed",
      status: "cancelled",
      summary: SUMMARY_FAILURE_MESSAGE,
      transcriptUrl: "https://stream.example/existing.jsonl",
      endedAt: new Date("2026-12-28T08:00:00Z"),
    },
    {
      id: "m-completed",
      status: "completed",
      summary: "### Overview\nDone.",
      transcriptUrl: "https://stream.example/done.jsonl",
      endedAt: new Date("2026-12-28T08:00:00Z"),
    },
  ]);
  const dispatched: string[] = [];

  for (const id of ["m-manual-cancel", "m-summary-failed", "m-completed"]) {
    const res = await handleTranscriptReady(
      store,
      async (meetingId) => {
        dispatched.push(meetingId);
      },
      { meetingId: id, transcriptUrl: "https://stream.example/new.jsonl" }
    );
    assert.deepEqual(res, { outcome: "ignored" });
  }

  assert.deepEqual(dispatched, []);
  assert.equal(rows.get("m-manual-cancel")?.status, "cancelled");
  assert.equal(rows.get("m-completed")?.status, "completed");
});

test("concurrent transition guard: if status changed before claim, dispatch is skipped", async () => {
  const store: TranscriptReadyStore = {
    async findMeeting() {
      return {
        id: "m-race",
        status: "processing",
        summary: null,
        transcriptUrl: null,
        endedAt: new Date("2026-12-28T09:00:00Z"),
      };
    },
    async claimForProcessing() {
      // Simulate concurrent update (e.g. meeting already completed/cancelled)
      return null;
    },
  };
  let dispatched = false;
  const result = await handleTranscriptReady(
    store,
    async () => {
      dispatched = true;
    },
    { meetingId: "m-race", transcriptUrl: "https://stream.example/race.jsonl" }
  );
  assert.deepEqual(result, { outcome: "ignored" });
  assert.equal(dispatched, false);
});

test("missing meeting returns not_found", async () => {
  const { store } = createInMemoryStore([]);
  const result = await handleTranscriptReady(store, async () => {}, {
    meetingId: "does-not-exist",
    transcriptUrl: "https://stream.example/x.jsonl",
  });
  assert.deepEqual(result, { outcome: "not_found" });
});

test("inngest.send failure after claim transitions meeting to retryable failed state", async () => {
  const { store, rows } = createInMemoryStore([
    {
      id: "m-dispatch-fail",
      status: "processing",
      summary: null,
      transcriptUrl: null,
      endedAt: new Date("2026-12-28T09:00:00Z"),
    },
  ]);

  await assert.rejects(
    () =>
      handleTranscriptReady(
        store,
        async () => {
          throw new Error("inngest send failed");
        },
        {
          meetingId: "m-dispatch-fail",
          transcriptUrl: "https://stream.example/fail.jsonl",
        }
      ),
    /inngest send failed/
  );

  const row = rows.get("m-dispatch-fail");
  assert.equal(row?.status, "cancelled");
  assert.equal(row?.summary, SUMMARY_FAILURE_MESSAGE);
  assert.equal(row?.transcriptUrl, "https://stream.example/fail.jsonl");
});

test("concurrent call.transcription_ready deliveries only claim and dispatch once", async () => {
  const { store, rows } = createInMemoryStore([
    {
      id: "m-concurrent",
      status: "processing",
      summary: null,
      transcriptUrl: null,
      endedAt: new Date("2026-12-28T09:00:00Z"),
    },
  ]);
  const dispatched: string[] = [];

  const [r1, r2] = await Promise.all([
    handleTranscriptReady(
      store,
      async (_meetingId, url) => {
        dispatched.push(url);
      },
      {
        meetingId: "m-concurrent",
        transcriptUrl: "https://stream.example/first.jsonl",
      }
    ),
    handleTranscriptReady(
      store,
      async (_meetingId, url) => {
        dispatched.push(url);
      },
      {
        meetingId: "m-concurrent",
        transcriptUrl: "https://stream.example/second.jsonl",
      }
    ),
  ]);

  const outcomes = [r1.outcome, r2.outcome].sort();
  assert.deepEqual(outcomes, ["dispatched", "ignored"]);
  assert.equal(dispatched.length, 1);
  assert.equal(rows.get("m-concurrent")?.transcriptUrl, dispatched[0]);
});

test("retention guard: late transcript webhook skips purged or redacted meetings without overwriting state", async () => {
  const meetingsById = new Map<
    string,
    TranscriptReadyMeetingRecord & WebhookRetentionSnapshot
  >([
    [
      "m-purged-late",
      {
        id: "m-purged-late",
        status: "cancelled",
        summary: TRANSCRIPT_TIMEOUT_MESSAGE,
        transcriptUrl: null,
        recordingUrl: null,
        endedAt: new Date("2026-12-28T08:00:00Z"),
        transcriptPurgedAt: new Date("2026-12-29T00:00:00Z"),
        recordingPurgedAt: null,
        redactedAt: null,
        legalHold: false,
      },
    ],
    [
      "m-redacted-late",
      {
        id: "m-redacted-late",
        status: "cancelled",
        summary: TRANSCRIPT_TIMEOUT_MESSAGE,
        transcriptUrl: null,
        recordingUrl: null,
        endedAt: new Date("2026-12-28T08:00:00Z"),
        transcriptPurgedAt: null,
        recordingPurgedAt: null,
        redactedAt: new Date("2026-12-29T01:00:00Z"),
        legalHold: false,
      },
    ],
  ]);

  const retentionGuardedStore: TranscriptReadyStore = {
    async findMeeting(meetingId) {
      const row = meetingsById.get(meetingId);
      return row ? { ...row } : null;
    },
    async claimForProcessing({
      meetingId,
      fromStatus,
      expectedSummary,
      transcriptUrl,
      now,
    }) {
      const guardResult = await applyRetentionGuardedMediaWebhookWithDeps(
        {
          async getMeeting(id) {
            const row = meetingsById.get(id);
            return row ? { ...row } : null;
          },
          async listDeletionScopes() {
            return [];
          },
          async updateMeetingAssetUrlIfEligible({ meetingId: id, url }) {
            const row = meetingsById.get(id);
            if (!row || row.status !== fromStatus) return false;
            if (expectedSummary !== undefined && row.summary !== expectedSummary) {
              return false;
            }
            if (row.transcriptPurgedAt || row.redactedAt) return false;
            row.status = "processing";
            row.transcriptUrl = url;
            if (fromStatus === "cancelled") {
              row.summary = null;
            }
            if (fromStatus === "active") {
              row.endedAt = now;
            }
            return true;
          },
        },
        { meetingId, asset: "transcript", url: transcriptUrl }
      );
      if (guardResult.status === "updated") {
        return { id: guardResult.meetingId };
      }
      if (guardResult.status === "not_found") {
        return { notFound: true };
      }
      return { skipped: true, reason: guardResult.reason };
    },
  };

  const dispatched: string[] = [];

  const purgedRes = await handleTranscriptReady(
    retentionGuardedStore,
    async (id) => {
      dispatched.push(id);
    },
    {
      meetingId: "m-purged-late",
      transcriptUrl: "https://stream.example/late-purged.jsonl",
    }
  );
  assert.equal(purgedRes.outcome, "skipped");
  assert.equal(meetingsById.get("m-purged-late")?.status, "cancelled");
  assert.equal(meetingsById.get("m-purged-late")?.transcriptUrl, null);
  assert.equal(
    meetingsById.get("m-purged-late")?.summary,
    TRANSCRIPT_TIMEOUT_MESSAGE
  );

  const redactedRes = await handleTranscriptReady(
    retentionGuardedStore,
    async (id) => {
      dispatched.push(id);
    },
    {
      meetingId: "m-redacted-late",
      transcriptUrl: "https://stream.example/late-redacted.jsonl",
    }
  );
  assert.equal(redactedRes.outcome, "skipped");
  assert.equal(meetingsById.get("m-redacted-late")?.status, "cancelled");
  assert.equal(meetingsById.get("m-redacted-late")?.transcriptUrl, null);
  assert.equal(
    meetingsById.get("m-redacted-late")?.summary,
    TRANSCRIPT_TIMEOUT_MESSAGE
  );

  assert.deepEqual(dispatched, []);
});
