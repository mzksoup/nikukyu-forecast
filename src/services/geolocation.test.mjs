import assert from "node:assert/strict";
import { test } from "node:test";
import { getIpGeolocation } from "./geolocation.js";

globalThis.window = { setTimeout, clearTimeout };

// freeipapiは座標と地名を返し、地名の変換(Nominatim)は指定の結果を返す
function stubFetch(nominatim) {
  globalThis.fetch = async (url) => {
    if (String(url).includes("nominatim")) return nominatim();
    return {
      ok: true,
      json: async () => ({
        latitude: 43.06,
        longitude: 141.35,
        countryName: "Japan",
        regionName: "Hokkaido",
        cityName: "Sapporo",
      }),
    };
  };
}

test("地名の変換が失敗しても、IPで取れた座標を返す", async () => {
  stubFetch(() => {
    throw new Error("nominatim down");
  });
  const location = await getIpGeolocation("test");
  assert.equal(location.lat, 43.06);
  assert.equal(location.lon, 141.35);
  assert.equal(location.source, "freeipapi");
});

test("地名の変換が空の時は、freeipapiの地名を使う", async () => {
  stubFetch(() => ({ ok: true, json: async () => ({}) }));
  const location = await getIpGeolocation("test");
  assert.equal(location.label, "Japan / Hokkaido / Sapporo");
});
