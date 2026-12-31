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
let broken = false; // trueの間は、中身の欠けた応答を返す(取得の失敗)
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
  const classes = (el) => el.className.split(" ").filter(Boolean);
  const canvasContext = new Proxy(
    { measureText: () => ({ width: 10 }) },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  const element = {
    style: {},
    className: "",
    // 本物と同じく、classNameを書き換えるとclassListにも反映される
    classList: {
      add: (name) => (element.className = [...new Set([...classes(element), name])].join(" ")),
      remove: (name) => (element.className = classes(element).filter((c) => c !== name).join(" ")),
      contains: (name) => classes(element).includes(name),
      toggle: (name, on) => (on ? element.classList.add(name) : element.classList.remove(name)),
    },
    clientWidth: 375,
    get offsetWidth() {
      return parseFloat(this.style.width) || 1700;
    },
    addEventListener: (type, listener) => (listeners[type] = listener),
    press: (key) => listeners.keydown?.({ key, preventDefault() {} }),
    click: () => listeners.click?.(),
    fire: (type, event) => listeners[type]?.(event),
    children: [],
    appendChild(child) {
      this.children.push(child);
      if (child.id) elements.set(child.id, child);
    },
    setAttribute() {},
    focus() {},
    replaceChildren(...nodes) {
      this.children = nodes;
    },
    getContext: () => canvasContext,
  };
  return element;
}

const byId = (id) => {
  if (!elements.has(id)) elements.set(id, fakeElement());
  return elements.get(id);
};

const docListeners = {};
let tick; // 10秒ごとの見張り。テストから手で動かす
globalThis.document = {
  getElementById: byId,
  querySelector: byId,
  createElement: fakeElement,
  addEventListener: (type, listener) => (docListeners[type] = listener),
  visibilityState: "visible",
};
globalThis.window = {
  addEventListener() {},
  setInterval: (fn) => ((tick = fn), 1),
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
const requests = [];
globalThis.fetch = async (url) => {
  requests.push(String(url));
  return { ok: true, json: async () => (broken ? { current: {}, hourly: {} } : fakeForecast()) };
};
// 時計だけを進められるようにする(日付の表示には影響しない)
let clockShift = 0;
const realNow = Date.now;
Date.now = () => realNow() + clockShift;

const settle = () => new Promise((resolve) => setImmediate(resolve));
const shownDate = () => byId("graph-date-indicator").innerText.split(" ")[0];
const reload = async () => {
  byId("demo-data-button").click();
  await settle();
};

test("日付をまたいで天気を取り直しても、選んだ日付がずれない", async () => {
  await import("./main.js");
  docListeners.DOMContentLoaded();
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
  assert.equal(cells.length, 7 * 24, "7日分がつながっている");
  assert.equal(cells.filter((html) => html.includes(">冷え込み<")).length, 1, "氷点下は「現在」の欄だけ");
  assert.equal(cells.filter((html) => html.includes(">安全<")).length, 7 * 24 - 1);
});

test("時間別の欄にも、直近24時間の雨雪が伝わる", async () => {
  stale = false;
  coldNow = false;
  snowTomorrow = true;
  await reload();
  const cellsOf = () => byId("graph-hourly-details").children.at(-1).children.map((c) => c.innerHTML);

  const tomorrow = cellsOf().slice(24, 48); // 0時の雪が24時間効く
  assert.equal(tomorrow.filter((html) => html.includes(">凍結注意<")).length, 24);
});

const HOUR = 60 * 60 * 1000;
const forecastRequests = () => requests.filter((url) => url.includes("api.open-meteo.com"));
const comeBack = async (after, state = "visible") => {
  clockShift += after;
  document.visibilityState = state;
  docListeners.visibilitychange?.();
  await settle();
};

test("1時間以上たって画面に戻ると、直前の場所の天気を取り直す", async () => {
  stale = false;
  snowTomorrow = false;
  window.isSecureContext = true;
  const coords = { latitude: 43.06, longitude: 141.35 };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { geolocation: { getCurrentPosition: (ok) => ok({ coords }) } },
  });
  byId("gps-load-button").click();
  await settle();
  await settle();
  const before = forecastRequests().length;

  await comeBack(HOUR - 1000);
  assert.equal(forecastRequests().length, before, "1時間未満は取り直さない");
  await comeBack(1000, "hidden");
  assert.equal(forecastRequests().length, before, "画面が隠れた時は取り直さない");
  await comeBack(0);
  assert.equal(forecastRequests().length, before + 1);
  assert.match(forecastRequests().at(-1), /latitude=43\.06&longitude=141\.35&/);
  await comeBack(0);
  assert.equal(forecastRequests().length, before + 1, "取り直した直後は取り直さない");
});

test("先の日を選んだまま日付をまたいで戻っても、同じ日付のまま", async () => {
  stale = true;
  await reload();
  byId("day-tab-4").click();
  stale = false;
  const before = forecastRequests().length;

  await comeBack(HOUR);

  assert.equal(forecastRequests().length, before + 1);
  assert.equal(shownDate(), label(3));
});

test("取り直しに失敗したら古い値を隠し、次に戻った時にすぐ取り直す", async () => {
  stale = false;
  await reload();
  const hidden = (id) => byId(id).classList.contains("hidden");

  broken = true;
  await comeBack(HOUR);
  assert.ok(hidden("result-card"), "古い値を「現在」として見せない");
  assert.ok(hidden("timeline-section"), "時間別の「現在」の欄も見せない");
  assert.ok(!hidden("error-card"));

  broken = false;
  await comeBack(0);
  assert.ok(!hidden("result-card"));
  assert.ok(!hidden("timeline-section"));
  assert.ok(hidden("error-card"), "成功したらエラーは消す");
});

test("現在地の取得中に別の場所へ切り替えたら、遅れて届いた現在地は使わない", async () => {
  stale = false;
  let arrive;
  navigator.geolocation.getCurrentPosition = (ok) => (arrive = ok);
  byId("gps-load-button").click();
  await reload(); // 待っている間に、別の場所(サンプル)へ切り替える
  const before = requests.length;

  arrive({ coords: { latitude: 26.21, longitude: 127.68 } });
  await settle();
  await settle();

  assert.equal(requests.length, before);
  assert.match(byId("location-name").innerText, /サンプル/);
});

test("別の地点に切り替えたら、取得が終わるまで前の地点の予報を見せない", async () => {
  stale = false;
  navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 43.06, longitude: 141.35 } });
  byId("gps-load-button").click();
  await settle();
  await settle();
  assert.ok(!byId("result-card").classList.contains("hidden"));

  byId("demo-data-button").click(); // 別の地点。応答はまだ
  assert.ok(byId("result-card").classList.contains("hidden"));
  assert.ok(byId("timeline-section").classList.contains("hidden"));

  await settle();
  assert.ok(!byId("result-card").classList.contains("hidden"));
  assert.ok(!byId("timeline-section").classList.contains("hidden"));
});

test("グラフを送って0時をまたぐと日付タブが翌日になり、戻すと今日に戻る", async () => {
  stale = false;
  navigator.geolocation.getCurrentPosition = () => {};
  await reload();
  byId("day-tab-1").click(); // 明日の0時が左端
  assert.equal(shownDate(), label(1));

  const graph = byId(".graph-outer-container");
  graph.press("ArrowLeft"); // 1時間戻ると今日の23時
  assert.equal(shownDate(), label(0));
  graph.press("ArrowRight");
  assert.equal(shownDate(), label(1));
});

test("グラフのcanvasは1日ごとに分かれ、合わせた幅が時間別の欄とそろう", async () => {
  stale = false;
  await reload();
  const widths = byId("graph-canvases").children.map((c) => parseFloat(c.style.width));

  assert.equal(widths.length, 7);
  assert.ok(widths.every((width) => width <= 24 * 70 + 18), "1枚は1日ぶんまで");
  assert.equal(
    widths.reduce((sum, width) => sum + width, 0),
    parseFloat(byId("graph-scroll-area").style.width),
  );
});

test("時間別の欄は、読み上げ用の日時を持つ", async () => {
  await reload();
  const cells = byId("graph-hourly-details").children.at(-1).children.map((c) => c.innerHTML);

  assert.ok(cells[25].includes(`<span class="sr-only">${label(1)} 1時</span>`));
});

test("時刻が進んでから「今日」を押しても、「現在」の欄がある位置へ移る", async () => {
  const RealDate = Date;
  const setClock = (time) => {
    const fixed = RealDate.parse(`${dateKey(0)}T${time}+09:00`);
    globalThis.Date = class extends RealDate {
      constructor(...args) {
        if (args.length) super(...args);
        else super(fixed);
      }
    };
  };
  try {
    setClock("13:00:00");
    await reload();
    setClock("14:30:00");
    byId("day-tab-0").click();

    assert.equal(byId("graph-scroll-area").style.transform, `translateX(-${13 * 70 - 44}px)`);
  } finally {
    globalThis.Date = RealDate;
  }
});

const watch = async (after, state = "visible") => {
  clockShift += after;
  document.visibilityState = state;
  tick();
  await settle();
};

test("画面を開いたままでも、1時間たつと取り直す", async () => {
  stale = false;
  await reload();
  const before = forecastRequests().length;

  await watch(HOUR - 1000);
  assert.equal(forecastRequests().length, before, "1時間未満は取り直さない");
  await watch(1000, "hidden");
  assert.equal(forecastRequests().length, before, "画面が隠れている間は取り直さない");
  await watch(0);
  assert.equal(forecastRequests().length, before + 1);
  await watch(0);
  assert.equal(forecastRequests().length, before + 1, "取り直した直後は取り直さない");
});

test("取り直しに失敗した後は、開いたままでは繰り返さない", async () => {
  stale = false;
  await reload();
  const before = forecastRequests().length;

  broken = true;
  await watch(HOUR);
  await watch(10_000);
  await watch(10_000);
  assert.equal(forecastRequests().length, before + 1, "電波がない間、10秒ごとに取りに行かない");

  broken = false;
  await comeBack(0);
  assert.equal(forecastRequests().length, before + 2, "画面に戻った時はすぐ取り直す");
});

test("指の操作が打ち切られても、区切りの位置で止まる", async () => {
  stale = false;
  await reload();
  const area = byId("graph-scroll-area");
  const x = () => Number(area.style.transform.match(/-?[\d.]+/)[0]);

  area.fire("touchstart", { touches: [{ clientX: 300 }] });
  area.fire("touchmove", { touches: [{ clientX: 280 }] });
  area.fire("touchcancel"); // 縦スクロールに切り替わった時などに、touchendの代わりに来る

  assert.equal(Math.abs(x() % 70), 0, `半端な位置(${x()})で止まらない`);
});
