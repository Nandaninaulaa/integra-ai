import { TRPCError } from "@trpc/server";

import { MeetingStatus } from "../types";

interface GenerateJoinTokenOptions {
  meetingId: string;
  userId: string;
  findOwnedMeetingStatus: (meetingId: string, userId: string) => Promise<MeetingStatus | null>;
  upsertStreamUser: () => Promise<void>;
  createToken: () => string;
}

/**
 * Enforces meeting ownership and joinability immediately before issuing a
 * Stream token, then rechecks after the asynchronous Stream user upsert.
 */
export async function generateJoinToken({
  meetingId,
  userId,
  findOwnedMeetingStatus,
  upsertStreamUser,
  createToken,
}: GenerateJoinTokenOptions): Promise<string> {
  const assertJoinable = async () => {
    const status = await findOwnedMeetingStatus(meetingId, userId);
    if (!status) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Meeting not found" });
    }
    if (status !== MeetingStatus.Upcoming && status !== MeetingStatus.Active) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Meeting is no longer joinable",
      });
    }
  };

  await assertJoinable();
  await upsertStreamUser();
  await assertJoinable();

  return createToken();
}
