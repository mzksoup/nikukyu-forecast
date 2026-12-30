import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateVerifiedSurfaceTemperature,
  getStatusMetadata,
  roundForDisplay,
} from "./temperature.js";

const Ta = 30; // 気温
const Rs = 800; // 日射量
const U = 2; // 風速

test("降水なし(P=0)は既存の計算結果と一致する", () => {
  const withoutP = calculateVerifiedSurfaceTemperature(Ta, Rs, U);
  const withP0 = calculateVerifiedSurfaceTemperature(Ta, Rs, U, 0);
  assert.equal(withP0, withoutP);
});

test("軽い降水(5mm/h)は無降水より路面温度が低くなる", () => {
  const dry = calculateVerifiedSurfaceTemperature(Ta, Rs, U, 0);
  const light = calculateVerifiedSurfaceTemperature(Ta, Rs, U, 5);
  assert.ok(light < dry);
});

test("豪雨(20mm/h)は路面温度がほぼ気温まで下がる", () => {
  const heavy = calculateVerifiedSurfaceTemperature(Ta, Rs, U, 20);
  assert.ok(Math.abs(heavy - Ta) < 0.5);
});

test("降水量が未定義/負値でも壊れない(0扱い)", () => {
  const base = calculateVerifiedSurfaceTemperature(Ta, Rs, U, 0);
  const undef = calculateVerifiedSurfaceTemperature(Ta, Rs, U, undefined);
  const negative = calculateVerifiedSurfaceTemperature(Ta, Rs, U, -5);
  assert.equal(undef, base);
  assert.equal(negative, base);
});

// 画面には小数1桁(toFixed(1))で出すので、判定も同じ丸め後の値で行い、
// 凡例「安全(25℃以下)/注意(25.1〜35℃)/危険(35.1〜45℃)/絶対NG(45.1℃以上)」と食い違わせない
test("危険度の境界: 小数1桁に丸めた値で判定する(25.04は表示が25.0℃なので安全)", () => {
  const label = (t) => getStatusMetadata(t).shortLabel;
  assert.equal(label(25.0), "安全");
  assert.equal(label(25.04), "安全");
  assert.equal(label(25.1), "注意");
  assert.equal(label(35.0), "注意");
  assert.equal(label(35.04), "注意");
  assert.equal(label(35.1), "危険");
  assert.equal(label(45.04), "危険");
  assert.equal(label(45.1), "絶対NG");
  assert.equal(label(-8), "安全");
});

test("明るい黄色の「注意」だけ、カードの文字を濃い色にする(darkText)", () => {
  assert.equal(getStatusMetadata(30).darkText, true);
  for (const t of [20, 40, 50]) assert.ok(!getStatusMetadata(t).darkText);
});

test("roundForDisplayは、画面表示(toFixed(1))と同じ値を数で返す", () => {
  assert.equal(roundForDisplay(25.04), 25);
  assert.equal(roundForDisplay(25.06), 25.1);
});

// 冬の夜の実測では路面は気温とほぼ同じか少し高いのに、下限がないと気温より4〜7℃低く出る
for (const [air, rad, wind] of [[0, 0, 1], [-5, 0, 1], [3, 50, 1]]) {
  test(`寒い時(気温${air}℃・日射${rad})は、路面温度が気温を下回らない`, () => {
    assert.equal(calculateVerifiedSurfaceTemperature(air, rad, wind), air);
  });
}

test("下限は10℃まで。気温10℃を超えても段差ができない", () => {
  assert.equal(calculateVerifiedSurfaceTemperature(10, 0, 0), 10);
  assert.equal(calculateVerifiedSurfaceTemperature(15, 0, 0), 10);
});

// 期待値は下限を足す前の出力。夏と日差しが強い時間は変えない
test("夏の夜と、日差しが強い時間の値は変わらない", () => {
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
  close(calculateVerifiedSurfaceTemperature(25, 0, 1), 18.10344827586207);
  close(calculateVerifiedSurfaceTemperature(3, 500, 2), 13.733695652173914);
  close(calculateVerifiedSurfaceTemperature(30, 800, 2), 50.434782608695656);
});

const statusOf = (surface, air, dewPoint, wet = false) =>
  getStatusMetadata(surface, { air, dewPoint, wet }).shortLabel;

test("気温3℃以下で雨雪があれば凍結注意(3.1℃は対象外)", () => {
  assert.equal(statusOf(3, 3, -10, true), "凍結注意");
  assert.equal(statusOf(3.1, 3.1, -10, true), "安全");
});

test("雨雪がなくても、露点との差が2℃以内なら霜で凍結注意(2.1℃は対象外)", () => {
  assert.equal(statusOf(1, 1, -1), "凍結注意");
  assert.equal(statusOf(1, 1, -1.1), "安全");
});

test("露点が欠けている時は、霜と判定しない", () => {
  assert.equal(statusOf(1, 1, null), "安全");
});

test("乾いていて気温0℃以下は冷え込み(0.1℃は対象外)", () => {
  assert.equal(statusOf(0, 0, -10), "冷え込み");
  assert.equal(statusOf(-0.1, -0.1, -10), "冷え込み");
  assert.equal(statusOf(0.1, 0.1, -10), "安全");
});

test("路面が25℃を超える時は、寒くても暑さの判定を優先する", () => {
  assert.equal(statusOf(25, 2, -10, true), "凍結注意");
  assert.equal(statusOf(25.1, 2, -10, true), "注意");
  assert.equal(statusOf(46, 2, 1, true), "絶対NG");
});
