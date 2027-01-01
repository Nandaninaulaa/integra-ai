import { and, eq, isNull } from "drizzle-orm";
import { meetings } from "@/db/schema";
import type { SummaryProcessingEvent } from "@/inngest/summary-processing-event";

/** Only the currently claimed job may read or overwrite a summary. */
export function summaryRunWhere(data: SummaryProcessingEvent) {
  return and(
    eq(meetings.id, data.meetingId),
    eq(meetings.status, "processing"),
    eq(meetings.transcriptUrl, data.transcriptUrl),
    isNull(meetings.transcriptPurgedAt),
    isNull(meetings.redactedAt),
    data.runId !== undefined ? eq(meetings.summaryRunId, data.runId) : isNull(meetings.summaryRunId)
  );
}


/** The read snapshot, owner and completed status must still match atomically. */
export function regenerationClaimWhere(data: {
  meetingId: string;
  userId: string;
  transcriptUrl: string;
  previousRunId: string | null;
}) {
  return and(
    eq(meetings.id, data.meetingId),
    eq(meetings.userId, data.userId),
    eq(meetings.status, "completed"),
    eq(meetings.transcriptUrl, data.transcriptUrl),
    isNull(meetings.transcriptPurgedAt),
    isNull(meetings.redactedAt),
    data.previousRunId === null
      ? isNull(meetings.summaryRunId)
      : eq(meetings.summaryRunId, data.previousRunId)
  );
}
