import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMunicipalityLabel } from "./location.js";

// Nominatimが実際に返す形(2026-12-30に確認)。北海道だけは、regionに地方名も入る
test("地方名(北海道地方)でなく、都道府県名を出す", () => {
  const address = { suburb: "中央区", city: "札幌市", province: "北海道", region: "北海道地方" };
  assert.equal(formatMunicipalityLabel(address), "北海道 札幌市");
});

test("都道府県と市町村を並べる", () => {
  assert.equal(formatMunicipalityLabel({ town: "軽井沢町", county: "北佐久郡", province: "長野県" }), "長野県 軽井沢町");
});
