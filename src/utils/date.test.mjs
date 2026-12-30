import assert from "node:assert/strict";
import { test } from "node:test";
import { getDayTabLabel } from "./date.js";

test("今日・明日・明後日は、呼び名と月日を返す", () => {
  assert.deepEqual(getDayTabLabel("2026-12-30", 0), { name: "今日", date: "12/30" });
  assert.deepEqual(getDayTabLabel("2026-12-31", 1), { name: "明日", date: "12/31" });
  assert.deepEqual(getDayTabLabel("2027-01-01", 2), { name: "明後日", date: "1/1" });
});

test("3日以上先は、曜日と月日を返す(年をまたいでも正しい)", () => {
  assert.deepEqual(getDayTabLabel("2027-01-02", 3), { name: "土", date: "1/2" });
  assert.deepEqual(getDayTabLabel("2027-01-05", 6), { name: "火", date: "1/5" });
});
