import assert from "node:assert/strict";
import { test } from "node:test";
import { searchPlaces } from "./place.js";

const hit = { results: [{ id: 1, name: "鎌倉市", admin1: "神奈川県", latitude: 35.31, longitude: 139.55 }] };
const nameOf = (url) => new URL(url).searchParams.get("name");

test("一部の問い合わせが失敗しても、取れた結果を使う", async () => {
  const places = await searchPlaces("鎌倉", async (url) => {
    if (nameOf(url) === "鎌倉市") return hit;
    throw new Error("timeout");
  });
  assert.equal(places[0].label, "神奈川県 鎌倉市");
});

test("すべて成功して候補がなければ空。失敗が混じって候補がなければエラー", async () => {
  assert.deepEqual(await searchPlaces("あああ", async () => ({})), []);
  await assert.rejects(
    searchPlaces("あああ", async (url) => {
      if (nameOf(url) === "あああ") throw new Error("offline");
      return {};
    }),
  );
});

test("空欄なら問い合わせない", async () => {
  assert.deepEqual(await searchPlaces("  ", () => assert.fail("呼ばれた")), []);
});
