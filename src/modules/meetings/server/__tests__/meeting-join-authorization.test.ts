import assert from "node:assert/strict";
import test from "node:test";
import { TRPCError } from "@trpc/server";

import { MeetingStatus } from "../../types";
import { generateJoinToken } from "../meeting-join-authorization";

const makeOptions = (
  findOwnedMeetingStatus: (meetingId: string, userId: string) => Promise<MeetingStatus | null>,
  upsertStreamUser = async () => {},
  createToken = () => "stream-token"
) => ({
  meetingId: "meeting-1",
  userId: "owner-1",
  findOwnedMeetingStatus,
  upsertStreamUser,
  createToken,
});

test("issues a token for owned upcoming and active meetings", async () => {
  for (const status of [MeetingStatus.Upcoming, MeetingStatus.Active]) {
    let upserts = 0;
    const token = await generateJoinToken(
      makeOptions(async () => status, async () => { upserts += 1; })
    );
    assert.equal(token, "stream-token");
    assert.equal(upserts, 1);
  }
});

test("rejects missing or non-owned meetings without touching Stream", async () => {
  let upserts = 0;
  await assert.rejects(
    generateJoinToken(makeOptions(async () => null, async () => { upserts += 1; })),
    (error: unknown) => error instanceof TRPCError && error.code === "NOT_FOUND"
  );
  assert.equal(upserts, 0);
});

test("rejects completed, cancelled and processing meetings", async () => {
  for (const status of [
    MeetingStatus.Completed,
    MeetingStatus.Cancelled,
    MeetingStatus.Processing,
  ]) {
    let upserts = 0;
    await assert.rejects(
      generateJoinToken(makeOptions(async () => status, async () => { upserts += 1; })),
      (error: unknown) => error instanceof TRPCError && error.code === "CONFLICT"
    );
    assert.equal(upserts, 0);
  }
});

test("rechecks status after Stream upsert before issuing a token", async () => {
  let reads = 0;
  let tokenCreated = false;
  const findStatus = async () => {
    reads += 1;
    return reads === 1 ? MeetingStatus.Active : MeetingStatus.Processing;
  };

  await assert.rejects(
    generateJoinToken(makeOptions(findStatus, async () => {}, () => {
      tokenCreated = true;
      return "stream-token";
    })),
    (error: unknown) => error instanceof TRPCError && error.code === "CONFLICT"
  );
  assert.equal(reads, 2);
  assert.equal(tokenCreated, false);
});
