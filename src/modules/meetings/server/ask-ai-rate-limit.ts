import { sql } from "drizzle-orm";
import type { db } from "@/db";
import { askAiRateLimits as limits } from "@/db/schema";

export const ASK_AI_HOURLY_LIMIT = 20;

export type AskAiMediaPolicyGate = {
  revokedAt: Date | null;
  allowTranscript: boolean;
};

export function isAskAiAllowedByMediaPolicy(
  policy: AskAiMediaPolicyGate
): boolean {
  return policy.revokedAt === null && policy.allowTranscript;
}

export async function reserveAskAiReplyForMediaPolicy(
  database: Pick<typeof db, "insert">,
  meetingId: string,
  userId: string,
  eventId: string,
  policy: AskAiMediaPolicyGate
) {
  if (!isAskAiAllowedByMediaPolicy(policy)) {
    return "deny" as const;
  }

  return reserveAskAiReply(database, meetingId, userId, eventId);
}

// Reserve before loading the transcript or paying for a completion. PostgreSQL
// serializes conflicting updates to this pair, even across server instances.
export async function reserveAskAiReply(
  database: Pick<typeof db, "insert">,
  meetingId: string,
  userId: string,
  eventId: string
) {
  const expired = sql`${limits.windowStart} + interval '1 hour' <= now()`;
  const alreadyAllowed = sql<boolean>`${eventId} = any(${limits.allowedEventIds})`;
  const [row] = await database
    .insert(limits)
    .values({ meetingId, userId, allowedEventIds: [eventId] })
    .onConflictDoUpdate({
      target: [limits.meetingId, limits.userId],
      set: {
        windowStart: sql`case when ${expired} then now() else ${limits.windowStart} end`,
        // Keep at most one ID per granted slot, even after the notice is sent.
        allowedEventIds: sql`case when ${expired} then excluded.allowed_event_ids
          when ${alreadyAllowed} or ${limits.requests} >= ${ASK_AI_HOURLY_LIMIT}
            then ${limits.allowedEventIds}
          else array_append(${limits.allowedEventIds}, ${eventId}::text) end`,
        requests: sql`case when ${expired} then 1
          when ${alreadyAllowed} or ${limits.noticeEventId} is not null then ${limits.requests}
          else ${limits.requests} + 1 end`,
        noticeEventId: sql`case when ${expired} then null
          when ${alreadyAllowed} then ${limits.noticeEventId}
          when ${limits.requests} >= ${ASK_AI_HOURLY_LIMIT} then ${eventId}
          else null end`,
      },
      // After the notice, only previously allowed events and the notice itself can retry.
      setWhere: sql`${expired} or ${alreadyAllowed}
        or ${limits.noticeEventId} is null or ${limits.noticeEventId} = ${eventId}`,
    })
    .returning({ allowed: alreadyAllowed });

  if (!row) return "skip";
  return row.allowed ? "allow" : "notify";
}
