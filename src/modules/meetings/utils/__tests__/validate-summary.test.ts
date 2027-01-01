import {test} from "node:test";
import assert from "node:assert/strict";
import {validateSummary} from "@/modules/meetings/utils/validate-summary";

test("throws on empty output", () => {
  assert.throws(() => validateSummary([]));
});

test('throw on wrong type',()=>{
  assert.throws(()=>validateSummary([{type:"no-text"}] as never))
})

test("throws on empty text", () => {
  assert.throws(() => validateSummary([{ type: "text", content: "" }] as never));
});

test("returns valid text", () => {
  const result = validateSummary([{ type: "text", content: "Summary here" }] as never);
  assert.equal(result, "Summary here");
});
 