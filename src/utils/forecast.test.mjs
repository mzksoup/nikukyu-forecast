import assert from "node:assert/strict";
import { test } from "node:test";
import { trimPastHours, validateForecast } from "./forecast.js";

const makeForecast = () => ({
  current: {
    time: "2026-07-01T01:30",
    temperature_2m: 25,
    shortwave_radiation: 300,
    wind_speed_10m: 2,
  },
  hourly: {
    time: ["2026-07-01T00:00", "2026-07-01T01:00"],
    temperature_2m: [20, 21],
    shortwave_radiation: [0, 120],
    wind_speed_10m: [1, 1],
  },
});

test("値がそろっていれば、そのまま返す", () => {
  const data = makeForecast();
  assert.equal(validateForecast(data), data);
});

test("現在の気温が欠けている(null)と、エラーにする", () => {
  const data = makeForecast();
  data.current.temperature_2m = null;
  assert.throws(() => validateForecast(data), /欠け/);
});

test("時間別の値が1つでも欠けていると、エラーにする(0℃などに置き換えて誤表示しない)", () => {
  const data = makeForecast();
  data.hourly.temperature_2m[1] = null;
  assert.throws(() => validateForecast(data), /欠け/);
});

test("時間別の配列が無い・短い場合もエラーにする", () => {
  const data = makeForecast();
  data.hourly.wind_speed_10m = [1];
  assert.throws(() => validateForecast(data), /欠け/);
  assert.throws(() => validateForecast({ current: makeForecast().current }), /欠け/);
});

// 実際のOpen-Meteoは、北極圏(北緯78.2°)で current.shortwave_radiation だけnullを返し、時間別は全部そろっていた
test("現在の日射量だけがnullなら、同じ時刻(正時)の時間別の値で補う", () => {
  const data = makeForecast();
  data.current.shortwave_radiation = null;
  validateForecast(data);
  assert.equal(data.current.shortwave_radiation, 120); // 01:30 → 01:00の値
});

test("現在の日射量がnullで、同じ時刻の時間別の値も無ければ、エラーにする", () => {
  const data = makeForecast();
  data.current.shortwave_radiation = null;
  data.current.time = "2026-07-02T09:15"; // 時間別に無い日時
  assert.throws(() => validateForecast(data), /欠け/);
});

test("日射量以外(風速など)は、nullなら補わずエラーにする", () => {
  const data = makeForecast();
  data.current.wind_speed_10m = null;
  assert.throws(() => validateForecast(data), /欠け/);
});

// 前日分を含む応答: 1/1 00:00 から 8日分。rainAt は雨が降った時刻の番号
function withPastDay(rainAt = [], currentHour = 24) {
  const time = Array.from({ length: 8 * 24 }, (_, i) => {
    const d = new Date(Date.UTC(2027, 0, 1, i));
    return d.toISOString().slice(0, 16);
  });
  return {
    current: { time: time[currentHour], precipitation: 0 },
    hourly: { time, precipitation: time.map((_, i) => (rainAt.includes(i) ? 0.1 : 0)) },
  };
}

test("前日分は取り除き、時間別データは今日から始まる", () => {
  const { hourly } = trimPastHours(withPastDay());
  assert.equal(hourly.time.length, 7 * 24);
  assert.equal(hourly.time[0], "2027-01-02T00:00");
  assert.equal(hourly.precipitation.length, 7 * 24);
  assert.equal(hourly.wet.length, 7 * 24);
});

test("直近24時間の雨雪: 昨日1時の雨は今日0時に効き、昨日0時の雨は効かない", () => {
  assert.equal(trimPastHours(withPastDay([1])).hourly.wet[0], true);
  assert.equal(trimPastHours(withPastDay([0])).hourly.wet[0], false);
});

test("現在の値にも雨雪の印が付く(今降っている場合を含む)", () => {
  assert.equal(trimPastHours(withPastDay([10], 30)).current.wet, true);
  assert.equal(trimPastHours(withPastDay([2], 30)).current.wet, false);
  const raining = withPastDay();
  raining.current.precipitation = 0.5;
  assert.equal(trimPastHours(raining).current.wet, true);
});

test("前日分がない応答や、形が崩れた応答でも壊れない", () => {
  const sevenDays = { current: {}, hourly: { time: Array(168).fill("x") } };
  assert.equal(trimPastHours(sevenDays).hourly.time.length, 168);
  assert.deepEqual(trimPastHours({}), {});
});
