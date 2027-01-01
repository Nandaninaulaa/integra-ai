import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePage } from "@/lib/filters";
import { agentsGetManySchema } from "@/modules/agents/schemas";
import { meetingsGetManySchema } from "@/modules/meetings/schemas";

test("invalid page query values fall back to page 1", () => {
  for (const value of ["0", "-2", "2.5", "3abc", "", "9007199254740993"]) {
    assert.equal(parsePage(value), 1, value);
  }
  assert.equal(parsePage("3"), 3);
});

for (const [name, schema] of [
  ["agents", agentsGetManySchema],
  ["meetings", meetingsGetManySchema],
] as const) {
  test(`${name} list input requires a positive integer page`, () => {
    for (const page of [0, -2, 2.5]) {
      assert.equal(schema.safeParse({ page }).success, false);
    }
    assert.equal(schema.parse({}).page, 1);
    assert.equal(schema.parse({ page: 3 }).page, 3);
  });
}

test("meetings list rejects fractional page sizes", () => {
  assert.equal(
    meetingsGetManySchema.safeParse({ pageSize: 2.5 }).success,
    false
  );
  assert.equal(meetingsGetManySchema.parse({ pageSize: 10 }).pageSize, 10);
});
