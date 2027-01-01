import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canRetrySummary,
  isFailedProcessingState,
  isMeetingStuckInProcessing,
  isTranscriptTimeoutFailure,
  PROCESSING_TIMEOUT_MS,
  resolveTranscriptReadyTransition,
  SUMMARY_FAILURE_MESSAGE,
  TRANSCRIPT_TIMEOUT_MESSAGE,
} from "../summary-processing";

const failed = {
  status: "cancelled",
  summary: SUMMARY_FAILURE_MESSAGE,
  transcriptUrl: "https://example.com/transcript",
} as const;

const timedOut = {
  status: "cancelled",
  summary: TRANSCRIPT_TIMEOUT_MESSAGE,
  transcriptUrl: null,
} as const;

test("a failed summary with a transcript can be retried", () => {
  assert.equal(canRetrySummary(failed), true);
  assert.equal(isFailedProcessingState(failed), true);
  assert.equal(isTranscriptTimeoutFailure(failed), false);
});

test("manual cancellation does not offer a summary retry or failed processing state", () => {
  assert.equal(canRetrySummary({ ...failed, summary: null }), false);
  assert.equal(isFailedProcessingState({ ...failed, summary: null }), false);
});

test("a failed summary needs a transcript to retry", () => {
  assert.equal(canRetrySummary({ ...failed, transcriptUrl: null }), false);
  assert.equal(canRetrySummary({ ...failed, transcriptUrl: "" }), false);
});

test("a meeting already processing cannot be retried", () => {
  assert.equal(canRetrySummary({ ...failed, status: "processing" }), false);
});

test("a transcript-timeout meeting renders failed processing state and becomes retryable once transcript arrives", () => {
  assert.equal(isTranscriptTimeoutFailure(timedOut), true);
  assert.equal(isFailedProcessingState(timedOut), true);
  assert.equal(canRetrySummary(timedOut), false);

  const withLateTranscript = {
    ...timedOut,
    transcriptUrl: "https://example.com/late-transcript.jsonl",
  };
  assert.equal(canRetrySummary(withLateTranscript), true);
});

test("isMeetingStuckInProcessing identifies stuck processing meetings after timeout", () => {
  const now = new Date("2026-12-28T10:00:00.000Z");
  const thirtyOneMinAgo = new Date(now.getTime() - PROCESSING_TIMEOUT_MS - 60_000);
  const tenMinAgo = new Date(now.getTime() - 10 * 60_000);

  // Stuck: processing, no transcript, ended > 30m ago
  assert.equal(
    isMeetingStuckInProcessing(
      { status: "processing", transcriptUrl: null, endedAt: thirtyOneMinAgo },
      now
    ),
    true
  );

  // Stuck: empty-string transcript, endedAt null, falls back to updatedAt > 30m ago
  assert.equal(
    isMeetingStuckInProcessing(
      { status: "processing", transcriptUrl: "   ", endedAt: null, updatedAt: thirtyOneMinAgo },
      now
    ),
    true
  );

  // Not stuck: within 30m window
  assert.equal(
    isMeetingStuckInProcessing(
      { status: "processing", transcriptUrl: null, endedAt: tenMinAgo },
      now
    ),
    false
  );

  // Not stuck: transcript already present
  assert.equal(
    isMeetingStuckInProcessing(
      {
        status: "processing",
        transcriptUrl: "https://example.com/transcript",
        endedAt: thirtyOneMinAgo,
      },
      now
    ),
    false
  );

  // Not stuck: already completed or cancelled
  assert.equal(
    isMeetingStuckInProcessing(
      { status: "completed", transcriptUrl: null, endedAt: thirtyOneMinAgo },
      now
    ),
    false
  );
  assert.equal(
    isMeetingStuckInProcessing(
      { status: "cancelled", transcriptUrl: null, endedAt: thirtyOneMinAgo },
      now
    ),
    false
  );
});

test("resolveTranscriptReadyTransition guards status transitions for normal, late, and ignored states", () => {
  assert.deepEqual(
    resolveTranscriptReadyTransition({ status: "processing", summary: null }),
    { action: "process", fromStatus: "processing" }
  );
  assert.deepEqual(
    resolveTranscriptReadyTransition({ status: "active", summary: null }),
    { action: "process", fromStatus: "active" }
  );
  assert.deepEqual(
    resolveTranscriptReadyTransition({
      status: "cancelled",
      summary: TRANSCRIPT_TIMEOUT_MESSAGE,
    }),
    { action: "process", fromStatus: "cancelled" }
  );
  assert.deepEqual(
    resolveTranscriptReadyTransition({ status: "cancelled", summary: null }),
    { action: "ignore" }
  );
  assert.deepEqual(
    resolveTranscriptReadyTransition({ status: "completed", summary: "Done" }),
    { action: "ignore" }
  );
  assert.deepEqual(
    resolveTranscriptReadyTransition({ status: "upcoming", summary: null }),
    { action: "ignore" }
  );
});
