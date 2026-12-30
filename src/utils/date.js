export function getJstDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

export function getJstHour(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    hour12: false,
  });
  return Number(formatter.format(date));
}

/**
 * 日付タブの呼び名と月日。
 * @param {string} dateKey 予報の日付 "YYYY-MM-DD"(日本時間)
 * @param {number} diff 今日から数えた日数
 */
export function getDayTabLabel(dateKey, diff) {
  const [year, month, day] = dateKey.split("-").map(Number);
  // 端末のタイムゾーンで曜日がずれないよう、UTCとして解釈する
  const weekday = "日月火水木金土"[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return { name: ["今日", "明日", "明後日"][diff] ?? weekday, date: `${month}/${day}` };
}
