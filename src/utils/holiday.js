// 日本の祝日を、法律の決まりから計算する(毎年の一覧の手入力や、外部サービスへの問い合わせをしない)
// shortcut: 2022年からの決まりだけを扱う。祝日法が改正されたら直す

const DAY_MS = 86400000;
const parse = (dateKey) => new Date(`${dateKey}T00:00:00Z`);

/** 振替休日・国民の休日を除いた、祝日そのものか */
function isNamedHoliday(date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  // 「第n月曜」の祝日
  const nthMonday = (n) => date.getUTCDay() === 1 && Math.ceil(day / 7) === n;
  // 春分・秋分の近似式(1980〜2099年)。正式な日付は前年2月の官報で決まる
  const equinox = (base) =>
    Math.floor(base + 0.242194 * (year - 1980)) - Math.floor((year - 1980) / 4);

  switch (month) {
    case 1: return day === 1 || nthMonday(2);
    case 2: return day === 11 || day === 23;
    case 3: return day === equinox(20.8431);
    case 4: return day === 29;
    case 5: return day >= 3 && day <= 5;
    case 7: return nthMonday(3);
    case 8: return day === 11;
    case 9: return nthMonday(3) || day === equinox(23.2488);
    case 10: return nthMonday(2);
    case 11: return day === 3 || day === 23;
    default: return false;
  }
}

export function isHoliday(dateKey) {
  const date = parse(dateKey);
  if (isNamedHoliday(date)) return true;

  const shift = (base, days) => new Date(base.getTime() + days * DAY_MS);
  // 国民の休日: 前後が祝日に挟まれた日
  if (isNamedHoliday(shift(date, -1)) && isNamedHoliday(shift(date, 1))) return true;
  // 振替休日: 直前に続く祝日の中に日曜がある
  for (let prev = shift(date, -1); isNamedHoliday(prev); prev = shift(prev, -1)) {
    if (prev.getUTCDay() === 0) return true;
  }
  return false;
}

/** 日付の色分けに使う区分。日曜と祝日は "holiday" */
export function getDayKind(dateKey) {
  const weekday = parse(dateKey).getUTCDay();
  if (weekday === 0 || isHoliday(dateKey)) return "holiday";
  return weekday === 6 ? "saturday" : "weekday";
}
