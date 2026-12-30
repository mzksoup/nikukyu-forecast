import assert from "node:assert/strict";
import { test } from "node:test";
import { getDayKind, isHoliday } from "./holiday.js";

// 内閣府「国民の祝日」CSV(2026-12-30取得)。振替休日と国民の休日を含む
// https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv
const OFFICIAL = {
  2022: "01-01 01-10 02-11 02-23 03-21 04-29 05-03 05-04 05-05 07-18 08-11 09-19 09-23 10-10 11-03 11-23",
  2023: "01-01 01-02 01-09 02-11 02-23 03-21 04-29 05-03 05-04 05-05 07-17 08-11 09-18 09-23 10-09 11-03 11-23",
  2024: "01-01 01-08 02-11 02-12 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-15 08-11 08-12 09-16 09-22 09-23 10-14 11-03 11-04 11-23",
  2025: "01-01 01-13 02-11 02-23 02-24 03-20 04-29 05-03 05-04 05-05 05-06 07-21 08-11 09-15 09-23 10-13 11-03 11-23 11-24",
  2026: "01-01 01-12 02-11 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23",
  2027: "01-01 01-11 02-11 02-23 03-21 03-22 04-29 05-03 05-04 05-05 07-19 08-11 09-20 09-23 10-11 11-03 11-23",
};

test("2022〜2027年の全日で、祝日の判定が内閣府の一覧と一致する", () => {
  for (const [year, list] of Object.entries(OFFICIAL)) {
    const actual = [];
    for (let t = Date.UTC(year, 0, 1); t <= Date.UTC(year, 11, 31); t += 86400000) {
      const key = new Date(t).toISOString().slice(0, 10);
      if (isHoliday(key)) actual.push(key.slice(5));
    }
    assert.equal(actual.join(" "), list, `${year}年`);
  }
});

test("日曜と祝日は休日、土曜は土曜。土曜が祝日なら休日が勝つ", () => {
  assert.equal(getDayKind("2027-01-02"), "saturday");
  assert.equal(getDayKind("2027-01-03"), "holiday"); // 日曜
  assert.equal(getDayKind("2027-01-01"), "holiday"); // 元日(金)
  assert.equal(getDayKind("2023-02-11"), "holiday"); // 土曜の建国記念の日
  assert.equal(getDayKind("2027-01-04"), "weekday");
});
