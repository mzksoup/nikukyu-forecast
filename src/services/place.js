import { fetchJsonWithTimeout } from "../utils/network.js";
import { mergePlaces, searchTerms } from "../utils/place.js";

// 1回の検索で最大6回問い合わせる(無料枠は非営利で1日1万回まで)。入力のたびではなく、検索を押した時だけ呼ぶ
export async function searchPlaces(query, fetchJson = fetchJsonWithTimeout) {
  const settled = await Promise.allSettled(
    searchTerms(query).map((name) => {
      const params = new URLSearchParams({ name, count: "10", language: "ja", countryCode: "JP" });
      return fetchJson(`https://geocoding-api.open-meteo.com/v1/search?${params}`, 5000);
    }),
  );
  const places = mergePlaces(query, settled.flatMap((s) => s.value?.results ?? []));
  // 通信の失敗を「見つからない」と伝えない
  const failed = settled.find((s) => s.status === "rejected");
  if (!places.length && failed) throw failed.reason;
  return places;
}
