import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchWeatherForecast } from "./weather.js";

test("風速は秒速(m/s)で受け取る。指定しないと時速(km/h)が返り、路面温度が低く出る", async () => {
  let requested;
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.fetch = async (url) => {
    requested = new URL(url);
    return { ok: true, json: async () => ({}) };
  };

  await fetchWeatherForecast(35.69, 139.69);

  assert.equal(requested.searchParams.get("wind_speed_unit"), "ms");
});
