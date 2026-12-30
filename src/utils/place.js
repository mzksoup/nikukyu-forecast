// 「大阪」「世田谷区」のように打った通りでは0件になる地名があるので、末尾の市区町村を付け外しして探す。
// 正規表現の後読みは古いSafariで構文エラーになるので使わない
const withoutSuffix = (name) => name.replace(/^(.{2,})[市区町村]$/, "$1");

export function searchTerms(query) {
  const typed = query.trim();
  if (!typed) return [];
  const base = withoutSuffix(typed);
  return [...new Set([typed, base, ...["市", "区", "町", "村"].map((s) => base + s)])];
}
