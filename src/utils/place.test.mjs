import assert from "node:assert/strict";
import { test } from "node:test";
import { searchTerms } from "./place.js";

test("末尾の市区町村を外し、付け直した言葉でも探す", () => {
  assert.deepEqual(searchTerms(" 世田谷区 "), ["世田谷区", "世田谷", "世田谷市", "世田谷町", "世田谷村"]);
  assert.deepEqual(searchTerms("大阪"), ["大阪", "大阪市", "大阪区", "大阪町", "大阪村"]);
});

test("1文字だけ残る場合は外さない。空欄は探さない", () => {
  assert.equal(searchTerms("津市")[0], "津市");
  assert.ok(!searchTerms("津市").includes("津"));
  assert.deepEqual(searchTerms("　"), []);
});
