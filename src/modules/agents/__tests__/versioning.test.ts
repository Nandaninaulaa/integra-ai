import assert from "node:assert/strict";
import test from "node:test";

import {
  getNextAgentVersionNumber,
  restoreAgentPromptVersion,
  shouldCreateAgentVersion,
} from "../versioning";

test("agent version numbering starts at one and increments", () => {
  assert.equal(getNextAgentVersionNumber(undefined), 1);
  assert.equal(getNextAgentVersionNumber(3), 4);
});

test("unchanged agent prompts do not create a duplicate version", () => {
  const snapshot = {
    name: "Assistant",
    instructions: "Be helpful",
    voice: "alloy",
  };

  assert.equal(shouldCreateAgentVersion(snapshot, { ...snapshot }), false);
});

test("name, instructions, or voice changes create a version", () => {
  const snapshot = {
    name: "Assistant",
    instructions: "Be helpful",
    voice: "alloy",
  };

  assert.equal(
    shouldCreateAgentVersion(snapshot, { ...snapshot, name: "Renamed" }),
    true
  );
  assert.equal(
    shouldCreateAgentVersion(snapshot, {
      ...snapshot,
      instructions: "Be concise",
    }),
    true
  );
  assert.equal(
    shouldCreateAgentVersion(snapshot, { ...snapshot, voice: "sage" }),
    true
  );
});

test("restoring a snapshot returns append-only forward configuration", () => {
  const snapshot = {
    name: "Previous assistant",
    instructions: "Use the old prompt",
    voice: "sage",
  };

  assert.deepEqual(restoreAgentPromptVersion(snapshot), snapshot);
  assert.equal(getNextAgentVersionNumber(5), 6);
});
