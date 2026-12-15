import test from "node:test";
import assert from "node:assert/strict";
import { summarizeActivity } from "./activity-card.js";

const at = (...parts) => new Date(...parts).getTime();

test("compares the open month with the same days of the month before", () => {
  const now = new Date(2026, 11, 15, 12);
  const { months, change } = summarizeActivity([
    at(2026, 11, 2), at(2026, 11, 3), at(2026, 11, 14),
    at(2026, 10, 2), at(2026, 10, 10), at(2026, 10, 28),
    at(2026, 5, 1), at(2026, 4, 31), at(2026, 11, 20),
  ], now);
  assert.deepEqual(months.map(({ total }) => total), [1, 0, 0, 0, 0, 3, 3]);
  assert.equal(change, 50);
});

test("has no change to show without leads in the earlier period", () => {
  assert.equal(summarizeActivity([at(2026, 2, 5)], new Date(2026, 2, 31)).change, null);
  assert.equal(summarizeActivity([], new Date(2026, 0, 1)).change, null);
});
