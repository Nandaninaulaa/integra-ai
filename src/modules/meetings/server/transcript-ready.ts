import {
  resolveTranscriptReadyTransition,
  TRANSCRIPT_TIMEOUT_MESSAGE,
} from "../utils/summary-processing";

export interface TranscriptReadyMeetingRecord {
  id: string;
  status: "upcoming" | "active" | "completed" | "processing" | "cancelled";
  summary: string | null;
  transcriptUrl: string | null;
  endedAt: Date | null;
}

export type ClaimForProcessingResult =
  | { id: string }
  | { skipped: true; reason: string }
  | { notFound: true }
  | null;

export interface TranscriptReadyStore {
  findMeeting(meetingId: string): Promise<TranscriptReadyMeetingRecord | null>;
  claimForProcessing(params: {
    meetingId: string;
    fromStatus: "processing" | "active" | "cancelled";
    expectedSummary?: string;
    transcriptUrl: string;
    now: Date;
  }): Promise<ClaimForProcessingResult>;
  markDispatchFailed?(params: {
    meetingId: string;
    transcriptUrl: string;
    now: Date;
  }): Promise<void>;
}

export type TranscriptReadyResult =
  | { outcome: "not_found" }
  | { outcome: "skipped"; reason: string }
  | { outcome: "ignored" }
  | { outcome: "dispatched"; meetingId: string };

/**
 * Handles `call.transcription_ready` with status-guarded transitions:
 * - `processing` (with empty/null `transcriptUrl`): saves `transcriptUrl` and dispatches summary processing.
 * - `active`: transitions `active -> processing`, saves `transcriptUrl`, and dispatches.
 * - `cancelled` with `TRANSCRIPT_TIMEOUT_MESSAGE` (late transcript): transitions
 *   `cancelled -> processing`, clears failure summary, saves `transcriptUrl`, and dispatches.
 * - `completed`, `upcoming`, already-claimed `processing`, or manually `cancelled`: ignored without overwriting state.
 */
export async function handleTranscriptReady(
  store: TranscriptReadyStore,
  dispatchSummary: (meetingId: string, transcriptUrl: string) => Promise<void>,
  params: { meetingId: string; transcriptUrl: string; now?: Date }
): Promise<TranscriptReadyResult> {
  const existing = await store.findMeeting(params.meetingId);
  if (!existing) {
    return { outcome: "not_found" };
  }

  const decision = resolveTranscriptReadyTransition(existing);
  if (decision.action === "ignore") {
    return { outcome: "ignored" };
  }

  const now = params.now ?? new Date();
  const claimed = await store.claimForProcessing({
    meetingId: existing.id,
    fromStatus: decision.fromStatus,
    expectedSummary:
      decision.fromStatus === "cancelled"
        ? TRANSCRIPT_TIMEOUT_MESSAGE
        : undefined,
    transcriptUrl: params.transcriptUrl,
    now,
  });

  if (!claimed) {
    return { outcome: "ignored" };
  }
  if ("notFound" in claimed) {
    return { outcome: "not_found" };
  }
  if ("skipped" in claimed) {
    return { outcome: "skipped", reason: claimed.reason };
  }

  try {
    await dispatchSummary(claimed.id, params.transcriptUrl);
  } catch (error) {
    if (store.markDispatchFailed) {
      await store.markDispatchFailed({
        meetingId: claimed.id,
        transcriptUrl: params.transcriptUrl,
        now,
      });
    }
    throw error;
  }
  return { outcome: "dispatched", meetingId: claimed.id };
}
