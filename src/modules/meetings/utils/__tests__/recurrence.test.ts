import test from "node:test";
import assert from "node:assert/strict";
import { nextOccurrence, nextOccurrenceInTimeZone, occurrencesBetween, recurrenceToRRule } from "../recurrence";

test("daily, weekly and biweekly recurrence", () => {
  const start = new Date("2027-01-04T09:00:00Z");
  assert.equal(nextOccurrence(start, "daily").toISOString(), "2027-01-05T09:00:00.000Z");
  assert.equal(nextOccurrence(start, "weekly").toISOString(), "2027-01-11T09:00:00.000Z");
  assert.equal(nextOccurrence(start, "biweekly").toISOString(), "2027-01-18T09:00:00.000Z");
});

test("monthly recurrence clamps month-end dates", () => {
  const jan31 = new Date("2027-01-31T09:00:00Z");
  assert.equal(nextOccurrence(jan31, "monthly").toISOString(), "2027-02-28T09:00:00.000Z");
});

test("generation is bounded and deterministic", () => {
  const values = occurrencesBetween(new Date("2027-01-01T09:00:00Z"), "weekly", new Date("2027-01-29T09:00:00Z"));
  assert.equal(values.length, 5);
  assert.equal(values[4]?.toISOString(), "2027-01-29T09:00:00.000Z");
});

test("RRULE mappings are compatible with calendar clients", () => {
  assert.equal(recurrenceToRRule("daily"), "FREQ=DAILY");
  assert.equal(recurrenceToRRule("weekly"), "FREQ=WEEKLY");
  assert.equal(recurrenceToRRule("biweekly"), "FREQ=WEEKLY;INTERVAL=2");
  assert.equal(recurrenceToRRule("monthly"), "FREQ=MONTHLY");
});

test("preserves New York wall-clock time across spring DST transition", () => {
  const before = new Date("2027-03-13T14:30:00.000Z");
  const next = nextOccurrenceInTimeZone(before, "daily", "America/New_York");
  assert.equal(next.toISOString(), "2027-03-14T13:30:00.000Z");
});

test("preserves New York wall-clock time across autumn DST transition", () => {
  const before = new Date("2027-11-06T13:30:00.000Z");
  const next = nextOccurrenceInTimeZone(before, "daily", "America/New_York");
  assert.equal(next.toISOString(), "2027-11-07T14:30:00.000Z");
});
