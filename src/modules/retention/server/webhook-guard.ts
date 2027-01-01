import { and, eq, inArray, isNull, notExists, or, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { meetingDeletionRequests, meetings } from "@/db/schema";

import type { DeletionScope } from "../types";
import {
  applyRetentionGuardedMediaWebhookWithDeps,
  type WebhookGuardDeps,
  type WebhookMediaAsset,
  type WebhookMediaGuardResult,
} from "./webhook-guard-logic";

export * from "./webhook-guard-logic";

const BLOCKING_DELETION_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "partial_failure",
] as const;

function blockingScopesForAsset(asset: WebhookMediaAsset): DeletionScope[] {
  return [asset, "assets", "meeting"];
}

async function updateMeetingAssetUrl(params: {
  meetingId: string;
  asset: WebhookMediaAsset;
  url: string;
  extraWhere?: SQL[];
  extraSet?: Partial<typeof meetings.$inferInsert>;
}): Promise<boolean> {
  const { meetingId, asset, url, extraWhere, extraSet } = params;
  const purgedColumn =
    asset === "transcript"
      ? meetings.transcriptPurgedAt
      : meetings.recordingPurgedAt;
  const urlColumn =
    asset === "transcript" ? meetings.transcriptUrl : meetings.recordingUrl;

  const baseSet =
    asset === "transcript"
      ? { transcriptUrl: url }
      : { recordingUrl: url };

  const updated = await db
    .update(meetings)
    .set({
      ...extraSet,
      ...baseSet,
    })
    .where(
      and(
        eq(meetings.id, meetingId),
        isNull(purgedColumn),
        isNull(meetings.redactedAt),
        or(eq(meetings.legalHold, false), isNull(urlColumn)),
        notExists(
          db
            .select({ id: meetingDeletionRequests.id })
            .from(meetingDeletionRequests)
            .where(
              and(
                eq(meetingDeletionRequests.targetMeetingId, meetingId),
                inArray(meetingDeletionRequests.status, [
                  ...BLOCKING_DELETION_STATUSES,
                ]),
                inArray(
                  meetingDeletionRequests.scope,
                  blockingScopesForAsset(asset)
                )
              )
            )
        ),
        ...(extraWhere ?? [])
      )
    )
    .returning({ id: meetings.id });

  return updated.length > 0;
}

export const drizzleWebhookGuardDeps: WebhookGuardDeps = {
  async getMeeting(meetingId: string) {
    const [row] = await db
      .select({
        id: meetings.id,
        transcriptPurgedAt: meetings.transcriptPurgedAt,
        recordingPurgedAt: meetings.recordingPurgedAt,
        redactedAt: meetings.redactedAt,
        legalHold: meetings.legalHold,
        transcriptUrl: meetings.transcriptUrl,
        recordingUrl: meetings.recordingUrl,
      })
      .from(meetings)
      .where(eq(meetings.id, meetingId));

    return row ?? null;
  },

  async listDeletionScopes(meetingId: string) {
    const rows = await db
      .select({ scope: meetingDeletionRequests.scope })
      .from(meetingDeletionRequests)
      .where(
        and(
          eq(meetingDeletionRequests.targetMeetingId, meetingId),
          inArray(meetingDeletionRequests.status, [...BLOCKING_DELETION_STATUSES])
        )
      );

    return rows.map((row) => row.scope);
  },

  async updateMeetingAssetUrlIfEligible({ meetingId, asset, url }) {
    return updateMeetingAssetUrl({ meetingId, asset, url });
  },
};

export async function applyRetentionGuardedMediaWebhook(input: {
  meetingId: string;
  asset: WebhookMediaAsset;
  url: string;
  extraWhere?: SQL[];
  extraSet?: Partial<typeof meetings.$inferInsert>;
}): Promise<WebhookMediaGuardResult> {
  const deps: WebhookGuardDeps =
    input.extraWhere || input.extraSet
      ? {
          getMeeting: drizzleWebhookGuardDeps.getMeeting,
          listDeletionScopes: drizzleWebhookGuardDeps.listDeletionScopes,
          updateMeetingAssetUrlIfEligible: (params) =>
            updateMeetingAssetUrl({
              ...params,
              extraWhere: input.extraWhere,
              extraSet: input.extraSet,
            }),
        }
      : drizzleWebhookGuardDeps;

  return applyRetentionGuardedMediaWebhookWithDeps(deps, {
    meetingId: input.meetingId,
    asset: input.asset,
    url: input.url,
  });
}
