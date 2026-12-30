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

test("前日分と露点を取得し、前日分は取り除いて返す", async () => {
  let requested;
  const time = Array.from({ length: 8 * 24 }, (_, i) => new Date(Date.UTC(2027, 0, 1, i)).toISOString().slice(0, 16));
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.fetch = async (url) => {
    requested = new URL(url);
    return { ok: true, json: async () => ({ current: { time: time[24] }, hourly: { time } }) };
  };

  const data = await fetchWeatherForecast(35.69, 139.69);

  assert.equal(requested.searchParams.get("past_days"), "1");
  for (const key of ["current", "hourly"]) {
    assert.ok(requested.searchParams.get(key).split(",").includes("dew_point_2m"), key);
  }
  assert.equal(data.hourly.time[0], "2027-01-02T00:00");
});
