import assert from "node:assert/strict";
import { test } from "node:test";
import { getWeatherIcon, getWeatherLabel } from "./weather.js";

test("天気コードが欠けた時は「晴れ」にしない", () => {
  assert.equal(getWeatherIcon(null, 0, 12), "overcast-day");
  assert.equal(getWeatherLabel(0, null, 12).label, "曇り");
});

test("WMOコード1(晴れ時々曇り)は夜間(20時)には夜用アイコンになる", () => {
  const icon = getWeatherIcon(1, 0, 20);
  assert.notEqual(icon, "overcast-day");
  assert.equal(icon, "overcast-night");
});

test("WMOコード1(晴れ時々曇り)は昼間(12時)は従来通り昼用アイコンのまま", () => {
  const icon = getWeatherIcon(1, 0, 12);
  assert.equal(icon, "overcast-day");
});

test("夜の曇りアイコンにも日本語ラベルがつく", () => {
  const { label, meteoconsName } = getWeatherLabel(0, 3, 20);
  assert.equal(meteoconsName, "overcast-night");
  assert.notEqual(label, "");
});

test("夜の雷雨も「雷雨」と出る", () => {
  assert.equal(getWeatherLabel(5, 95, 22).label, "雷雨");
});

test("雷のコードがない激しい雨は、雷雨にしない(文字も絵も雨)", () => {
  assert.equal(getWeatherLabel(25, 65, 12).label, "激しい雨");
  assert.equal(getWeatherIcon(65, 25, 12), "rain");
});

test("雨の時の絵は、getWeatherIcon の基準だけで決まる", () => {
  for (const mm of [0.5, 1, 3, 10, 20]) {
    assert.equal(getWeatherLabel(mm, 51, 12).meteoconsName, getWeatherIcon(51, mm, 12), `${mm}mm`);
  }
});
