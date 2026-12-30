const MUNICIPALITY_KEYS = [
  "city",
  "town",
  "village",
  "municipality",
  "administrative",
  "city_district",
  "county",
  "suburb",
  "hamlet",
  "locality",
];

const PREFECTURE_KEYS = [
  "state",
  "province",
  "state_district",
  "prefecture",
];

export function pickMunicipalityName(address) {
  for (const key of MUNICIPALITY_KEYS) {
    const value = address?.[key];
    // 東京都の町村などは city に「東京」が入るので、市区町村名としては使わない
    if (value && value !== "東京") return value;
  }
  return "";
}

export function pickPrefectureName(address) {
  for (const key of PREFECTURE_KEYS) {
    const value = address?.[key];
    if (value) return value;
  }
  return "";
}

export function formatMunicipalityLabel(address) {
  // 東京都だけは都道府県の項目がないので、都道府県コードから補う
  const prefecture =
    pickPrefectureName(address) ||
    (address?.["ISO3166-2-lvl4"] === "JP-13" ? "東京都" : "");
  const municipality = pickMunicipalityName(address);

  if (prefecture && municipality) {
    return `${prefecture} ${municipality}`;
  }

  return prefecture || municipality || "";
}
