import {
  CANVAS_HEIGHT,
  FORECAST_DAYS,
  GRAPH_PADDING_LEFT,
  HOUR_STEP_WIDTH,
  REFETCH_AFTER_MS,
} from "./constants.js";
import {
  getDayTabLabel,
  getJstDateParts,
  getJstHour,
} from "./utils/date.js";
import { getDayKind } from "./utils/holiday.js";
import { getWeatherLabel } from "./utils/weather.js";
import {
  calculateVerifiedSurfaceTemperature,
  getStatusMetadata,
} from "./utils/temperature.js";
import {
  getIpGeolocation,
  reverseGeocodeMunicipality,
} from "./services/geolocation.js";
import { fetchWeatherForecast } from "./services/weather.js";
import { renderResultCard } from "./render/result-card.js";
import { renderHourlyGraphDetails } from "./render/timeline.js";
import { drawCanvasGraph } from "./canvas/graph.js";
import {
  keyboardScrollTarget,
  leftColumnIndex,
  snapScrollOffset,
} from "./utils/scroll.js";
import { validateForecast } from "./utils/forecast.js";
import { clearSavedPlace, loadSavedPlace, savePlace } from "./utils/place.js";
import { initPlaceSearch } from "./render/place-search.js";

// グローバルデータ保持
let weatherForecastData = null;
let selectedDayOffset = 0; // 予報データの先頭の日から数えた日数

// グラフ描画・スクロール用システム（DOMContentLoadedで安全に初期化）
let canvasHolder, scrollArea, outerContainer;
const dayCanvases = [];

// ドラッグ制御用ステート
let isDragging = false;
let startX = 0;
let scrollLeftOffset = 0; // 現在のスクロール量
let maxScrollWidth = 1200; // 時間別グラフ全体の幅
let timelineFirstDay = 0; // グラフの左端の日(予報データの先頭から数えた日数)
let timelineLength = 0; // グラフに並ぶ時間帯の数
let timelineCurrentHour = 0; // 「現在」の印を付けた時刻
let viewportWidth = 0;
let daySyncTimer = null;
let lastKnownCurrentOffset = 0; // 前回tick時点のcurrentOffset(変化検知用)

// グラフエリア（Canvasサイズ設定）
const canvasHeight = CANVAS_HEIGHT;
const hourStepWidth = HOUR_STEP_WIDTH; // 1時間あたりの幅px
const graphPaddingLeft = GRAPH_PADDING_LEFT;
let graphRenderToken = 0;
// 起動時のデモと現在地の取得が重なっても、最後に始めた取得の結果だけを使う
let predictionToken = 0;
// 画面に戻った時に取り直すための、直前に天気を取りに行った場所と時刻
let lastRequest = null;
// 現在地の取得は数秒かかる。その間に地名が選ばれたら、遅れて届いた現在地は使わない
let locationToken = 0;
let closePlaceSearch;

// --- DOM要素とイベントリスナーの安全な初期化処理 ---
function initDOMElements() {
  canvasHolder = document.getElementById("graph-canvases");
  scrollArea = document.getElementById("graph-scroll-area");
  outerContainer = document.querySelector(".graph-outer-container");
}

function getForecastBaseDateKey() {
  return weatherForecastData?.hourly?.time?.[0]?.slice(0, 10) || "";
}

function getCurrentForecastDayOffset() {
  const baseDateKey = getForecastBaseDateKey();
  if (!baseDateKey) return 0;

  const { year, month, day } = getJstDateParts(new Date());
  const currentDate = new Date(Date.UTC(year, month - 1, day));
  const [baseYear, baseMonth, baseDay] = baseDateKey
    .split("-")
    .map(Number);
  const baseDate = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay));

  return Math.max(
    0,
    Math.round((currentDate.getTime() - baseDate.getTime()) / 86400000),
  );
}

// 古い天気を「現在」として出さないように、同じ場所で取り直す
function refetchIfStale() {
  if (document.visibilityState !== "visible" || !lastRequest) return;
  if (Date.now() - lastRequest.at < REFETCH_AFTER_MS) return;
  fetchPrediction(lastRequest.lat, lastRequest.lon);
}

function startDaySyncTimer() {
  if (daySyncTimer) return;

  daySyncTimer = window.setInterval(() => {
    // 画面を点けたままだと visibilitychange が来ないので、ここでも見る。
    // 失敗した後(at=0)は繰り返さず、画面に戻るか操作されるのを待つ
    if (lastRequest?.at) refetchIfStale();
    if (!weatherForecastData) return;

    const currentOffset = getCurrentForecastDayOffset();
    // currentOffsetが変化した(日付が繰り上がった)ときだけ処理する。
    // 変化なしでも毎tick再描画すると、selectedDayOffset===currentOffsetの
    // 通常状態(本日タブを見ている間)で10秒ごとに無駄な再描画が走り、
    // ユーザーがドラッグしたスクロール位置が現在時刻へ戻されてしまう。
    if (currentOffset === lastKnownCurrentOffset) return;
    lastKnownCurrentOffset = currentOffset;

    // 先の日を見ていても、タブの呼び名(今日・明日)がずれるので描き直す
    renderTimeline();
  }, 10000);
}

function setupEventListeners() {
  // 日付タブ(作るのは一度だけ。押すたびに作り直すと、キーボードのフォーカスが消える)
  const dayTabs = document.getElementById("day-tabs");
  for (let i = 0; dayTabs && i < FORECAST_DAYS; i++) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `day-tab-${i}`;
    tab.addEventListener("click", () => changeActiveDay(i));
    dayTabs.appendChild(tab);
  }

  // GPS取得・デモデータ
  document
    .getElementById("gps-load-button")
    ?.addEventListener("click", getGeolocatedWeather);
  document
    .getElementById("demo-data-button")
    ?.addEventListener("click", tryDemoData);

  closePlaceSearch = initPlaceSearch((place) => {
    savePlace(place);
    showPlace(place);
  });

  document.addEventListener("visibilitychange", refetchIfStale);

  // アコーディオン
  ["acc-logic", "acc-safety", "acc-disclaimer", "acc-faq"].forEach((id) => {
    document
      .getElementById(`${id}-button`)
      ?.addEventListener("click", () => toggleAccordion(id));
  });

  if (!scrollArea) return;

  // キーボード操作(←→で1時間ぶん、Home/Endで両端)。ドラッグできない人も別の時間帯を見られる
  outerContainer?.addEventListener("keydown", (e) => {
    const target = keyboardScrollTarget(
      e.key,
      scrollLeftOffset,
      getMinScroll(),
      hourStepWidth,
    );
    if (target === null) return;
    e.preventDefault();
    scrollToX(target);
  });

  // マウスイベント
  scrollArea.addEventListener("mousedown", (e) =>
    handleDragStart(e.clientX),
  );
  window.addEventListener("mousemove", (e) => handleDragMove(e.clientX));
  window.addEventListener("mouseup", () => handleDragEnd());

  // タッチイベント (スマホ・タブレット対応)
  scrollArea.addEventListener("touchstart", (e) => {
    handleDragStart(e.touches[0].clientX);
  });
  scrollArea.addEventListener("touchmove", (e) => {
    handleDragMove(e.touches[0].clientX);
  });
  scrollArea.addEventListener("touchend", () => {
    handleDragEnd();
  });
  // 端末が操作を打ち切ると touchend が来ないので、同じように終わらせる
  scrollArea.addEventListener("touchcancel", () => {
    handleDragEnd();
  });
}

// --- アコーディオン展開処理 ---
function toggleAccordion(id) {
  const content = document.getElementById(`${id}-content`);
  const icon = document.getElementById(`${id}-icon`);

  if (!content || !icon) return;
  const isHidden = content.classList.contains("hidden");
  if (isHidden) {
    content.classList.remove("hidden");
    icon.classList.add("rotate-180");
  } else {
    content.classList.add("hidden");
    icon.classList.remove("rotate-180");
  }
  // 開閉の状態を、スクリーンリーダーに伝える
  document
    .getElementById(`${id}-button`)
    ?.setAttribute("aria-expanded", String(isHidden));
}

// --- GPS連動およびデータ取得（ハイブリッド位置特定） ---
function getGeolocatedWeather() {
  const loader = document.getElementById("loading-state");
  const errorCard = document.getElementById("error-card");
  const loadingText = document.getElementById("loading-text");

  closePlaceSearch?.();
  const token = ++locationToken;
  if (errorCard) errorCard.classList.add("hidden");
  if (loader) loader.classList.remove("hidden");
  if (loadingText) loadingText.innerText = "現在地を特定中...";

  const geoOptions = {
    enableHighAccuracy: false,
    timeout: 8000,
    maximumAge: 300000,
  };

  if (!window.isSecureContext && location.hostname !== "localhost") {
    fallbackToIPGeolocation(
      new Error("secure context required for geolocation"),
      token,
    );
    return;
  }

  if (!navigator.geolocation) {
    fallbackToIPGeolocation(new Error("geolocation unavailable"), token);
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      if (token !== locationToken) return;
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      if (loadingText)
        loadingText.innerText = "都道府県・市区町村名を取得中...";

      let locationLabel = "";
      try {
        locationLabel = await reverseGeocodeMunicipality(lat, lon);
      } catch (error) {
        console.warn("GPS位置の逆ジオコーディングに失敗しました:", error);
      }
      if (token !== locationToken) return;

      clearSavedPlace();
      setLocationName(
        locationLabel
          ? `${locationLabel} (GPS現在地)`
          : `GPS現在地 (緯度:${lat.toFixed(2)} / 経度:${lon.toFixed(2)})`,
      );
      fetchPrediction(lat, lon);
    },
    (error) => {
      if (token !== locationToken) return;
      console.warn(
        "GPSでの位置情報特定に失敗したため、IP推定に切り替えます:",
        error,
      );
      fallbackToIPGeolocation(error, token);
    },
    geoOptions,
  );
}

async function fallbackToIPGeolocation(reason, token) {
  if (token !== locationToken) return;
  const loadingText = document.getElementById("loading-text");
  if (loadingText)
    loadingText.innerText = "GPSが使えないため、IPから現在地を推定中...";
  try {
    const location = await getIpGeolocation(reason);
    if (token !== locationToken) return;
    clearSavedPlace();
    setLocationName(
      location.label ? `${location.label} (IP推定)` : "IP推定の現在地",
    );
    if (loadingText) {
      loadingText.innerText =
        location.source === "freeipapi"
          ? "freeipapi.com で位置を推定しました"
          : "ipapi.co で位置を推定しました";
    }
    await fetchPrediction(location.lat, location.lon);
  } catch (error) {
    if (token !== locationToken) return;
    console.error("すべての位置特定APIが失敗しました。", error);
    showStartPlace();
  }
}

// 見出しは、現在地(とサンプル)か、自分で指定した場所かを示す
function setLocationName(name, heading = "現在地") {
  document.getElementById("location-label").innerText = heading;
  document.getElementById("location-name").innerText = name;
}

function showPlace({ label, lat, lon }) {
  locationToken++;
  setLocationName(label, "指定した地点");
  fetchPrediction(lat, lon);
}

// 起動時と、現在地が取れなかった時。前に選んだ場所がなければサンプルを出す
function showStartPlace() {
  const saved = loadSavedPlace();
  if (saved) showPlace(saved);
  else tryDemoData();
}

function tryDemoData() {
  locationToken++;
  const errorCard = document.getElementById("error-card");
  if (errorCard) errorCard.classList.add("hidden");
  setLocationName("東京都 新宿区 (サンプル)");
  fetchPrediction(35.69, 139.69);
}

function showError(msg) {
  const loader = document.getElementById("loading-state");
  if (loader) loader.classList.add("hidden");
  const errorCard = document.getElementById("error-card");
  if (errorCard) {
    errorCard.classList.remove("hidden");
    document.getElementById("error-message").innerText = msg;
  }
}

async function fetchPrediction(lat, lon) {
  const loader = document.getElementById("loading-state");
  if (loader) {
    loader.classList.remove("hidden");
    document.getElementById("loading-text").innerText =
      "最新の気象予測データを解析中...";
  }

  // 別の地点に切り替える時は、新しい地点名の下に前の地点の予報を残さない
  if (lastRequest && (lastRequest.lat !== lat || lastRequest.lon !== lon)) {
    document.getElementById("result-card")?.classList.add("hidden");
    document.getElementById("timeline-section")?.classList.add("hidden");
  }

  const requestToken = ++predictionToken;
  // 成功時でなく開始時に覚える。地点名は取得の前に書き換わっているので、失敗してもこの場所で取り直す
  lastRequest = { lat, lon, at: Date.now() };
  document.getElementById("error-card")?.classList.add("hidden");
  let responseData = null;
  try {
    responseData = validateForecast(await fetchWeatherForecast(lat, lon));
  } catch (error) {
    if (requestToken !== predictionToken) return;
    if (loader) loader.classList.add("hidden");
    lastRequest.at = 0; // 次に画面へ戻った時、時間を待たずに取り直す
    // 古い値や前の場所の値を「現在」と誤解しないように隠す。成功すると描き直して戻る
    document.getElementById("result-card")?.classList.add("hidden");
    document.getElementById("timeline-section")?.classList.add("hidden");
    showError(
      error instanceof Error
        ? error.message
        : "気象予測データのロードに失敗しました。接続状態をご確認ください。",
    );
    return;
  }

  if (requestToken !== predictionToken) return;
  if (loader) loader.classList.add("hidden");
  document.getElementById("result-card")?.classList.remove("hidden");

  const iconBox = document.getElementById("location-icon-box");
  if (iconBox)
    iconBox.className = "p-2.5 bg-emerald-50 text-emerald-600 rounded-xl";

  // 新しいデータは今日が先頭。日付をまたいだ後でも同じ日付を選び続けるように、番号を数え直す
  selectedDayOffset = Math.max(0, selectedDayOffset - getCurrentForecastDayOffset());
  lastKnownCurrentOffset = 0;
  weatherForecastData = responseData;
  renderAllForecasts();
}

// 上部カードと「現在」の欄は、同じcurrentの値で判定する
function currentConditions(current) {
  return { air: current.temperature_2m, dewPoint: current.dew_point_2m, wet: current.wet };
}

function renderAllForecasts() {
  if (!weatherForecastData) return;

  const current = weatherForecastData.current;
  const currentSurface = calculateVerifiedSurfaceTemperature(
    current.temperature_2m,
    current.shortwave_radiation,
    current.wind_speed_10m,
    current.precipitation,
  );
  const meta = getStatusMetadata(currentSurface, currentConditions(current));

  const resultCard = document.getElementById("result-card");
  renderResultCard(resultCard, current, currentSurface, meta);

  // --- 2. お散歩タイムラインの更新 ---
  const timelineSection = document.getElementById("timeline-section");
  if (timelineSection) timelineSection.classList.remove("hidden");

  renderTimeline();
}

function getMinScroll() {
  if (!scrollArea) {
    return -(maxScrollWidth - viewportWidth);
  }

  return -(scrollArea.offsetWidth - viewportWidth);
}

function updateDayTabUI() {
  const currentOffset = getCurrentForecastDayOffset();
  const indicator = document.getElementById("graph-date-indicator");

  for (let i = 0; i < FORECAST_DAYS; i++) {
    const tab = document.getElementById(`day-tab-${i}`);
    if (!tab) continue;

    const dateKey = weatherForecastData?.hourly?.time?.[i * 24]?.slice(0, 10);
    const diff = i - currentOffset;
    const selected = i === selectedDayOffset;
    // 過ぎた日は、押しても今日に戻るだけなので隠す
    const visibility = diff < 0 || !dateKey ? "hidden" : "flex";
    const kind = dateKey ? getDayKind(dateKey) : "weekday";
    // 土曜は青、日曜と祝日は赤
    const textColor =
      { saturday: "text-blue-700", holiday: "text-red-700" }[kind] ??
      (selected ? "text-slate-800" : "text-slate-600 hover:text-slate-800");
    const background = selected ? "bg-white shadow-sm" : "";
    tab.className = `day-tab ${visibility} flex-1 min-h-11 flex-col items-center justify-center rounded-lg whitespace-nowrap transition-custom ${background} ${textColor}`;
    tab.setAttribute("aria-pressed", String(selected));
    if (!dateKey) continue;

    const { name, date } = getDayTabLabel(dateKey, diff);
    // 色が見えない人にも伝わるように、読み上げ用の文字を添える
    const spoken = { saturday: "土曜日", holiday: "休日" }[kind] ?? "";
    tab.innerHTML = `<span>${name}</span><span class="text-[10px] font-medium">${date}</span><span class="sr-only">${spoken}</span>`;

    // 先の日ほど予報は外れやすいので、3日より先は目安と分かるようにする
    if (selected && indicator) {
      indicator.innerText = `${date} ${name}${diff >= 3 ? "（目安）" : ""}`;
    }
  }
}

function changeActiveDay(dayOffset) {
  selectedDayOffset = Math.max(dayOffset, getCurrentForecastDayOffset());
  updateDayTabUI();
  showDay(selectedDayOffset);
}

// 左端に見えている時間帯の日を、日付タブに映す。描き直しはしない
function applyScroll() {
  scrollArea.style.transform = `translateX(${scrollLeftOffset}px)`;
  const column = leftColumnIndex(scrollLeftOffset, hourStepWidth, timelineLength);
  const day = timelineFirstDay + Math.floor(column / 24);
  if (day === selectedDayOffset) return;
  selectedDayOffset = day;
  updateDayTabUI();
}

function scrollToX(targetX) {
  if (!scrollArea) return;
  const minScroll = getMinScroll();
  scrollLeftOffset = Math.max(minScroll, Math.min(0, targetX));
  applyScroll();
}

// 今日は現在の時間帯が、先の日は0時が見える位置へ移る
function showDay(dayOffset) {
  // 隠れている間は幅が測れず、左端に戻って選んだ日が失われるので動かさない
  if (!scrollArea || !timelineLength || !outerContainer.clientWidth) return;
  let targetPixel = (dayOffset - timelineFirstDay) * 24 * hourStepWidth;
  if (dayOffset === timelineFirstDay) {
    const currentX = timelineCurrentHour * hourStepWidth;
    targetPixel = window.matchMedia("(max-width: 640px)").matches
      ? currentX - graphPaddingLeft
      : currentX - viewportWidth / 2 + graphPaddingLeft;
  }
  scrollArea.style.transition = "none";
  scrollToX(-targetPixel);
}

// 7日分を1枚にすると端末のcanvasの大きさの上限を超えるので、1日ごとに分けて描く
function drawGraph(dataPoints, renderToken) {
  if (!canvasHolder) return;
  // 高DPI(Retina)ディスプレイ対応: Canvasのにじみを除去するスケーリング
  const dpr = window.devicePixelRatio || 1;
  const dayWidth = 24 * hourStepWidth;
  const dayCount = Math.ceil(dataPoints.length / 24);
  while (dayCanvases.length < dayCount) {
    dayCanvases.push(document.createElement("canvas"));
  }
  canvasHolder.replaceChildren(...dayCanvases.slice(0, dayCount));

  for (let day = 0; day < dayCount; day++) {
    const canvas = dayCanvases[day];
    const left = day * dayWidth;
    // 右端の余白は最後の1枚が持つ
    const width = day === dayCount - 1 ? maxScrollWidth - left : dayWidth;
    canvas.width = width * dpr;
    canvas.height = canvasHeight * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${canvasHeight}px`;
    canvas.style.flexShrink = "0";
    const ctx = canvas.getContext("2d");
    // 全体を同じ座標で描き、この日の範囲だけを残す
    ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
    drawCanvasGraph({
      ctx,
      dataPoints,
      maxScrollWidth,
      canvasHeight,
      hourStepWidth,
      graphPaddingLeft,
      shouldAbort: () => renderToken !== graphRenderToken,
    }).catch((error) => {
      console.error("キャンバス描画に失敗しました:", error);
    });
  }
}

// 今日の0時から予報の最後までを、切れ目なく並べる。過ぎた日には戻れない
function renderTimeline() {
  if (!weatherForecastData || !scrollArea) return;

  const hourly = weatherForecastData.hourly;
  const current = weatherForecastData.current;
  const renderToken = ++graphRenderToken;
  const currentDayOffset = getCurrentForecastDayOffset();
  if (selectedDayOffset <= currentDayOffset) {
    selectedDayOffset = currentDayOffset;
  }
  updateDayTabUI();
  const currentHourVal = getJstHour(new Date());

  const points = [];

  for (let idx = currentDayOffset * 24; idx < hourly.time.length; idx++) {
    const timeStr = hourly.time[idx];
    const dateObj = new Date(timeStr);
    const hour = dateObj.getHours();
    const diff = Math.floor(idx / 24) - currentDayOffset;
    const isToday = diff === 0;
    const date = getDayTabLabel(timeStr.slice(0, 10), diff).date;
    // 「現在」セルは正時の予報値でなく、上部カードと同じcurrent(実測)値を使い、両者の表示を一致させる
    const isNowCell = isToday && hour === currentHourVal;
    const temp = isNowCell ? current.temperature_2m : hourly.temperature_2m[idx];
    const rad = isNowCell ? current.shortwave_radiation : hourly.shortwave_radiation[idx];
    const wind = isNowCell ? current.wind_speed_10m : hourly.wind_speed_10m[idx];
    const precipitation = isNowCell
      ? (current.precipitation ?? 0)
      : (hourly.precipitation?.[idx] ?? 0);
    const weathercode = isNowCell
      ? (current.weather_code ?? current.weathercode ?? null)
      : (hourly.weather_code?.[idx] ?? hourly.weathercode?.[idx] ?? null);
    const calculatedTs = calculateVerifiedSurfaceTemperature(
      temp,
      rad,
      wind,
      precipitation,
    );
    const weatherLabel = getWeatherLabel(precipitation, weathercode, hour);

    points.push({
      hour,
      temp,
      rad,
      wind,
      precipitation,
      weathercode,
      surfaceTemp: calculatedTs,
      meta: getStatusMetadata(
        calculatedTs,
        isNowCell
          ? currentConditions(current)
          : { air: temp, dewPoint: hourly.dew_point_2m?.[idx], wet: hourly.wet?.[idx] },
      ),
      weatherLabel: weatherLabel.label,
      isCurrent: isNowCell,
      date,
      // 日の境目の目印(今日の先頭には付けない)
      dayLabel: hour === 0 && !isToday ? date : undefined,
    });
  }

  timelineFirstDay = currentDayOffset;
  timelineLength = points.length;
  timelineCurrentHour = currentHourVal;
  viewportWidth = outerContainer.clientWidth;
  maxScrollWidth = 2 * graphPaddingLeft + (points.length - 1) * hourStepWidth;
  scrollArea.style.width = `${maxScrollWidth}px`;

  renderHourlyGraphDetails(
    document.getElementById("graph-hourly-details"),
    points,
  );
  drawGraph(points, renderToken);
  showDay(selectedDayOffset);

  window.lucide?.createIcons();
}

// --- ドラッグ ＆ スワイプ操作用インタラクション設計 ---
let startClientX = 0;

function handleDragStart(clientX) {
  if (!scrollArea) return;
  isDragging = true;
  startClientX = clientX;
  startX = scrollLeftOffset;
  scrollArea.style.transition = "none";
}

// ラバーバンド効果付きドラッグ
function handleDragMove(clientX) {
  if (!isDragging || !scrollArea) return;
  const deltaX = clientX - startClientX;
  let targetX = startX + deltaX;

  const minScroll = getMinScroll();
  if (targetX > 0) {
    targetX = targetX * 0.3;
  } else if (targetX < minScroll) {
    targetX = minScroll + (targetX - minScroll) * 0.3;
  }

  scrollLeftOffset = targetX;
  applyScroll();
}

// 滑らかなスナップ補正
function handleDragEnd() {
  if (!isDragging || !scrollArea) return;
  isDragging = false;

  scrollArea.style.transition =
    "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";

  scrollLeftOffset = snapScrollOffset(
    scrollLeftOffset,
    getMinScroll(),
    hourStepWidth,
  );

  applyScroll();
}

// 画面幅変化時の自動リサイズ
// 幅が変わった時だけ。スマホはアドレスバーの出入りでも resize が出る(高さだけ変わる)ため、
// 毎回描き直すと、見ている時間帯から現在の位置へ戻されてしまう
let lastResizeWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastResizeWidth) return;
  lastResizeWidth = window.innerWidth;
  renderTimeline();
});

// DOM構築完了後に安全に起動
document.addEventListener("DOMContentLoaded", () => {
  initDOMElements();
  setupEventListeners();
  // アイコン用スクリプト(外部CDN)が読めない時、ここで止まると天気が出ない。アイコンだけ諦める
  window.lucide?.createIcons();
  startDaySyncTimer();

  // 起動時に白紙画面を防ぐ
  showStartPlace();
});
