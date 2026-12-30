// 「大阪」「世田谷区」のように打った通りでは0件になる地名があるので、末尾の市区町村を付け外しして探す。
// 正規表現の後読みは古いSafariで構文エラーになるので使わない
const withoutSuffix = (name) => name.replace(/^(.{2,})[市区町村]$/, "$1");

// 「神奈川県横浜市」のように打たれたら、都道府県は検索に使わず、候補の絞り込みに使う
function splitPrefecture(query) {
  const [, prefecture = "", name = query.trim()] =
    query.trim().match(/^(北海道|東京都|京都府|大阪府|.{2,3}県)\s*(.+)$/) ?? [];
  return { prefecture, name };
}

export function searchTerms(query) {
  const { name: typed } = splitPrefecture(query);
  if (!typed) return [];
  const base = withoutSuffix(typed);
  return [...new Set([typed, base, ...["市", "区", "町", "村"].map((s) => base + s)])];
}

// 検索(Open-Meteo)で出ないか、別の場所が出る市・区。
// 緯度経度は国土地理院の住所検索(https://msearch.gsi.go.jp/address-search/)から2026-12-30に取得
const SUPPLEMENT = [
  ["東京都", "東京都", 35.6895, 139.6917],
  ["富山市", "富山県", 36.6959, 137.2137],
  ["高知市", "高知県", 33.5587, 133.5311],
  ["江東区", "東京都", 35.6732, 139.817],
  ["品川区", "東京都", 35.609, 139.7302],
  ["杉並区", "東京都", 35.6995, 139.6365],
  ["豊島区", "東京都", 35.7261, 139.7167],
  ["文京区", "東京都", 35.7078, 139.7527],
];
const MAX_CANDIDATES = 8;

function toPlace({ name, admin1, admin2, latitude, longitude }) {
  // admin2には地名の繰り返しや英字(Fukuoka-shi)が混じる
  const area = admin2 && admin2 !== name && admin2 !== admin1 && !/^[A-Za-z]/.test(admin2) ? admin2 : "";
  return {
    name,
    label: admin1 && admin1 !== name ? [admin1, name].join(" ") : name,
    detail: [admin1, area].filter(Boolean).join(" "),
    lat: latitude,
    lon: longitude,
  };
}

export function mergePlaces(query, results) {
  const { prefecture, name: typed } = splitPrefecture(query);
  const extra = SUPPLEMENT.filter(([name]) => name === typed || name.slice(0, -1) === typed).map(
    ([name, admin1, latitude, longitude]) => toPlace({ name, admin1, latitude, longitude }),
  );
  const found = [...new Map(results.map((r) => [r.id, r])).values()]
    .filter((r) => r.name && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .sort((a, b) => (b.population || 0) - (a.population || 0))
    .map(toPlace)
    .filter((p) => !extra.some((e) => e.label === p.label));
  // 画面で見分けられない候補は、先にある方(人口が多い方)だけ残す
  const places = [...extra, ...found].filter((p) => p.detail.startsWith(prefecture));
  const shown = places.map((p) => [p.name, p.detail].join());
  return places.filter((_, i) => shown.indexOf(shown[i]) === i).slice(0, MAX_CANDIDATES);
}

// addor.jp には別のページも置くので、キーにアプリ名を入れる
const STORAGE_KEY = "nikukyu:place";

export function loadSavedPlace(storage) {
  try {
    const { label, lat, lon } = JSON.parse((storage ?? globalThis.localStorage).getItem(STORAGE_KEY));
    const valid = typeof label === "string" && label && typeof lat === "number" && typeof lon === "number";
    return valid && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { label, lat, lon } : null;
  } catch {
    return null;
  }
}

export function savePlace({ label, lat, lon }, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(STORAGE_KEY, JSON.stringify({ label, lat, lon }));
  } catch {
    // 保存できないブラウザ(プライベートモードなど)では、次に開いた時に覚えていないだけ
  }
}

export function clearSavedPlace(storage) {
  try {
    (storage ?? globalThis.localStorage).removeItem(STORAGE_KEY);
  } catch {
    // 同上
  }
}
