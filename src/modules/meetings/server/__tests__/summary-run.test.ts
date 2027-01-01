import assert from "node:assert/strict";
import { test } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { regenerationClaimWhere, summaryRunWhere } from "../summary-run";

const data = { meetingId: "meeting-1", transcriptUrl: "https://example.test/transcript" };
const dialect = new PgDialect();

test("run guards fence stale jobs and retained transcript changes", () => {
  const { sql, params } = dialect.sqlToQuery(summaryRunWhere({ ...data, runId: "run-2" })!);
  assert.match(sql, /"status" =/);
  assert.match(sql, /"summary_run_id" =/);
  assert.match(sql, /"transcript_url" =/);
  assert.match(sql, /"transcript_purged_at" is null/);
  assert.match(sql, /"redacted_at" is null/);
  assert.deepEqual(params, [data.meetingId, "processing", data.transcriptUrl, "run-2"]);
});

test("legacy events cannot modify newly claimed jobs", () => {
  const { sql, params } = dialect.sqlToQuery(summaryRunWhere(data)!);
  assert.match(sql, /"summary_run_id" is null/);
  assert.deepEqual(params, [data.meetingId, "processing", data.transcriptUrl]);
});

test("regeneration atomically claims only a completed owner-scoped snapshot", () => {
  const { sql, params } = dialect.sqlToQuery(regenerationClaimWhere({
    ...data, userId: "owner-1", previousRunId: "run-1",
  })!);
  assert.match(sql, /"user_id" =/);
  assert.match(sql, /"status" =/);
  assert.match(sql, /"summary_run_id" =/);
  assert.match(sql, /"transcript_purged_at" is null/);
  assert.deepEqual(params, [data.meetingId, "owner-1", "completed", data.transcriptUrl, "run-1"]);
});
