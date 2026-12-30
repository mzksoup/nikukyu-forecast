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

// 東京都は都道府県の項目がなく、場所によって city に「東京」が入る(2026-12-30に確認)
const tokyo = (address) => formatMunicipalityLabel({ ...address, "ISO3166-2-lvl4": "JP-13" });

test("東京の町村は「東京」でなく町村名を出す", () => {
  assert.equal(tokyo({ town: "奥多摩町", city_district: "西多摩郡", city: "東京" }), "東京都 奥多摩町");
  assert.equal(tokyo({ village: "小笠原村", city: "東京" }), "東京都 小笠原村");
});

test("市の名前が administrative にしかない場所(八王子駅前)", () => {
  assert.equal(tokyo({ administrative: "八王子市", city: "東京" }), "東京都 八王子市");
});

test("東京の区と市にも東京都を付ける。市区町村がなければ東京都だけ", () => {
  assert.equal(tokyo({ city: "新宿区" }), "東京都 新宿区");
  assert.equal(tokyo({ city: "東京" }), "東京都");
});
