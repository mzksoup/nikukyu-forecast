import assert from "node:assert/strict";
import { test } from "node:test";
import { clearSavedPlace, loadSavedPlace, mergePlaces, savePlace, searchTerms } from "./place.js";

test("末尾の市区町村を外し、付け直した言葉でも探す", () => {
  assert.deepEqual(searchTerms(" 世田谷区 "), ["世田谷区", "世田谷", "世田谷市", "世田谷町", "世田谷村"]);
  assert.deepEqual(searchTerms("大阪"), ["大阪", "大阪市", "大阪区", "大阪町", "大阪村"]);
});

test("1文字だけ残る場合は外さない。空欄は探さない", () => {
  assert.equal(searchTerms("津市")[0], "津市");
  assert.ok(!searchTerms("津市").includes("津"));
  assert.deepEqual(searchTerms("　"), []);
});

const api = (id, name, admin1, admin2, population) => ({ id, name, admin1, admin2, population, latitude: 36, longitude: 138 });

test("重複を除き、人口の多い順に並べる", () => {
  const places = mergePlaces("軽井沢", [
    api(2, "軽井沢", "岩手県", "花巻市"),
    api(1, "軽井沢", "長野県", "北佐久郡", 20023),
    api(2, "軽井沢", "岩手県", "花巻市"),
  ]);
  assert.deepEqual(places.map((p) => p.label), ["長野県 軽井沢", "岩手県 軽井沢"]);
  assert.equal(places[0].detail, "長野県 北佐久郡");
});

test("市・郡が地名と同じ時と英字の時は省く。都道府県と地名が同じなら1つにする", () => {
  const places = mergePlaces("x", [
    api(1, "福岡市", "福岡県", "Fukuoka-shi", 3),
    api(2, "大阪市", "大阪府", "大阪市", 2),
    api(3, "東京都", "東京都", undefined, 1),
  ]);
  assert.deepEqual(places.map((p) => [p.label, p.detail]), [
    ["福岡県 福岡市", "福岡県"],
    ["大阪府 大阪市", "大阪府"],
    ["東京都", "東京都"],
  ]);
});

test("検索で出ない市・区は、補助の一覧を先頭に足す。末尾がなくても当たる", () => {
  assert.equal(mergePlaces("品川", [api(1, "品川区", "愛媛県", "")])[0].label, "東京都 品川区");
  assert.equal(mergePlaces("豊島区", [])[0].label, "東京都 豊島区");
  assert.equal(mergePlaces("富山市", [])[0].label, "富山県 富山市");
  assert.equal(mergePlaces("東京", [])[0].label, "東京都");
  assert.deepEqual(mergePlaces("品", []), []);
});

test("候補は8件まで。座標がないものは出さない", () => {
  const many = Array.from({ length: 12 }, (_, i) => api(i, "中央区", "県" + i, ""));
  assert.equal(mergePlaces("中央区", many).length, 8);
  assert.deepEqual(mergePlaces("x", [{ id: 1, name: "x", admin1: "y" }]), []);
});

const memory = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
};

test("選んだ場所を保存し、読み出し、消せる", () => {
  const storage = memory();
  savePlace({ label: "長野県 軽井沢", lat: 36.35, lon: 138.63, detail: "長野県 北佐久郡" }, storage);
  assert.deepEqual(loadSavedPlace(storage), { label: "長野県 軽井沢", lat: 36.35, lon: 138.63 });
  clearSavedPlace(storage);
  assert.equal(loadSavedPlace(storage), null);
});

test("壊れた保存値は無視し、保存が使えないブラウザでも止まらない", () => {
  for (const bad of ["{", "null", '{"label":"a","lat":"1","lon":2}', '{"label":"","lat":1,"lon":2}', '{"label":"a","lat":999,"lon":2}']) {
    assert.equal(loadSavedPlace({ getItem: () => bad }), null, bad);
  }
  const broken = new Proxy({}, { get: () => () => { throw new Error("SecurityError"); } });
  assert.equal(loadSavedPlace(broken), null);
  assert.doesNotThrow(() => savePlace({ label: "a", lat: 1, lon: 2 }, broken));
  assert.doesNotThrow(() => clearSavedPlace(broken));
});

test("表示が同じ候補は1つにする(「清水 静岡県 静岡市」が2件返る)", () => {
  const places = mergePlaces("清水", [api(1, "清水", "静岡県", "静岡市", 10), api(2, "清水", "静岡県", "静岡市")]);
  assert.equal(places.length, 1);
});

test("都道府県を付けて打っても探せる。その都道府県の候補だけを出す", () => {
  assert.equal(searchTerms("神奈川県横浜市")[0], "横浜市");
  assert.equal(searchTerms("長野県 軽井沢町")[0], "軽井沢町");
  assert.equal(searchTerms("京都府")[0], "京都府");
  const places = mergePlaces("長野県軽井沢町", [api(1, "軽井沢", "岩手県", "花巻市", 9), api(2, "軽井沢", "長野県", "北佐久郡")]);
  assert.deepEqual(places.map((p) => p.label), ["長野県 軽井沢"]);
  assert.equal(mergePlaces("東京都品川区", [])[0].label, "東京都 品川区");
});

test("「東京都 東京」でも、補助の一覧の東京都が残る", () => {
  assert.equal(mergePlaces("東京都 東京", [])[0]?.label, "東京都");
});
