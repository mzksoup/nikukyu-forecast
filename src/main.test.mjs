import assert from "node:assert/strict";
import { test } from "node:test";
import { getDayTabLabel, getJstDateParts } from "./utils/date.js";

// main.js(画面の起動)を、最小の偽の画面の上でそのまま動かす。依存(jsdom等)は足さない。
// 「日付をまたいで開いたままのページ」は、1日前から始まる予報を返して作る
const DAY_MS = 86400000;
const { year, month, day } = getJstDateParts();
const dateKey = (offset) =>
  new Date(Date.UTC(year, month - 1, day) + offset * DAY_MS).toISOString().slice(0, 10);
const label = (offset) => getDayTabLabel(dateKey(offset), offset).date;

let stale = true; // trueの間は、昨日から始まる予報を返す
let coldNow = false; // trueの間は、currentだけ氷点下にする
let snowTomorrow = false; // trueの間は、時間別が1℃で、明日の0時だけ雪

function fakeForecast() {
  const first = stale ? -1 : 0;
  const time = Array.from(
    { length: 7 * 24 },
    (_, i) => `${dateKey(first + Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`,
  );
  const fill = (value) => time.map(() => value);
  return {
    current: {
      time: time[0],
      temperature_2m: coldNow ? -5 : 10,
      dew_point_2m: -10,
      shortwave_radiation: coldNow ? 0 : 100,
      wind_speed_10m: 2,
      precipitation: 0,
      weather_code: 0,
    },
    hourly: {
      time,
      temperature_2m: fill(snowTomorrow ? 1 : 10),
      dew_point_2m: fill(-10),
      shortwave_radiation: fill(100),
      wind_speed_10m: fill(2),
      precipitation: time.map((_, i) => (snowTomorrow && i === 24 ? 0.1 : 0)),
      weather_code: fill(0),
    },
  };
}

const elements = new Map();

function fakeElement() {
  const listeners = {};
  const canvasContext = new Proxy(
    { measureText: () => ({ width: 10 }) },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  return {
    style: {},
    classList: { add() {}, remove() {}, contains: () => false },
    clientWidth: 375,
    offsetWidth: 1700,
    addEventListener: (type, listener) => (listeners[type] = listener),
    click: () => listeners.click?.(),
    children: [],
    appendChild(child) {
      this.children.push(child);
      if (child.id) elements.set(child.id, child);
    },
    setAttribute() {},
    getContext: () => canvasContext,
  };
}

const byId = (id) => {
  if (!elements.has(id)) elements.set(id, fakeElement());
  return elements.get(id);
};

let boot;
globalThis.document = {
  getElementById: byId,
  querySelector: byId,
  createElement: fakeElement,
  addEventListener: (type, listener) => (boot = listener),
};
globalThis.window = {
  addEventListener() {},
  setInterval: () => 1,
  setTimeout,
  clearTimeout,
  matchMedia: () => ({ matches: true }),
  innerWidth: 375,
};
globalThis.Image = class {
  set src(_) {
    queueMicrotask(() => this.onerror());
  }
};
globalThis.fetch = async () => ({ ok: true, json: async () => fakeForecast() });

const settle = () => new Promise((resolve) => setImmediate(resolve));
const shownDate = () => byId("graph-date-indicator").innerText.split(" ")[0];
const reload = async () => {
  byId("demo-data-button").click();
  await settle();
};

test("日付をまたいで天気を取り直しても、選んだ日付がずれない", async () => {
  await import("./main.js");
  boot();
  await settle();
  assert.equal(shownDate(), label(0), "またいだ直後は今日");

  stale = false;
  await reload();
  assert.equal(shownDate(), label(0), "今日を見ていて取り直しても今日");

  stale = true;
  await reload();
  byId("day-tab-4").click(); // 昨日始まりの5番目 = 今日の3日後
  assert.equal(shownDate(), label(3));

  stale = false;
  await reload();
  assert.equal(shownDate(), label(3), "先の日を選んで取り直しても同じ日付");
});

test("上部カードと「現在」の欄は同じ判定になる", async () => {
  stale = false;
  coldNow = true;
  await reload();
  byId("day-tab-0").click();

  assert.match(byId("result-card").innerHTML, /冷え込み（気温0℃以下）/);
  const cells = byId("graph-hourly-details").children.at(-1).children.map((c) => c.innerHTML);
  assert.equal(cells.filter((html) => html.includes(">冷え込み<")).length, 1, "氷点下は「現在」の欄だけ");
  assert.equal(cells.filter((html) => html.includes(">安全<")).length, 23);
});

test("時間別の欄にも、直近24時間の雨雪が伝わる", async () => {
  stale = false;
  coldNow = false;
  snowTomorrow = true;
  await reload();
  const cellsOf = () => byId("graph-hourly-details").children.at(-1).children.map((c) => c.innerHTML);

  byId("day-tab-1").click(); // 明日は0時の雪が24時間効く
  assert.equal(cellsOf().filter((html) => html.includes(">凍結注意<")).length, 24);
});
