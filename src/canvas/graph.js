import { getWeatherIcon } from "../utils/weather.js";
import { roundForDisplay } from "../utils/temperature.js";
import {
  SURFACE_TEMP_SAFE_MAX,
  SURFACE_TEMP_CAUTION_MAX,
  SURFACE_TEMP_DANGER_MAX,
} from "../constants.js";

const METEOCONS_CDN_BASE = "https://cdn.meteocons.com/3.0.0-next.10/svg/fill";
const meteoconsIconCache = new Map();
// 配信元が応答しないと onload も onerror も呼ばれず、グラフ全体が白紙のままになる
// shortcut: これより遅れた絵は次の描き直しまで出ない。遅い回線で困るなら、届いた時に描き直す
const ICON_TIMEOUT_MS = 3000;

function loadMeteoconsIcon(iconName) {
  if (!iconName) return Promise.resolve(null);

  if (meteoconsIconCache.has(iconName)) {
    return meteoconsIconCache.get(iconName);
  }

  const promise = new Promise((resolve) => {
    const img = new Image();
    const giveUp = () => {
      meteoconsIconCache.delete(iconName);
      resolve(null);
    };
    const timer = setTimeout(giveUp, ICON_TIMEOUT_MS);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      giveUp();
    };
    img.src = `${METEOCONS_CDN_BASE}/${iconName}.svg`;
  });

  meteoconsIconCache.set(iconName, promise);
  return promise;
}

// データラベルの描画範囲(ベースラインからの相対値)。bold 10px sans-serif の
// 実測に合わせた概算で、衝突判定とテストのボックス計算で同じ値を使う。
const LABEL_ASCENT = 8;
const LABEL_DESCENT = 3;

/**
 * 線分と軸平行矩形が交差するか(Liang-Barsky)
 * @returns {boolean}
 */
function segmentIntersectsRect(x1, y1, x2, y2, rect) {
  let tMin = 0;
  let tMax = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;

  // 各境界について、線分の媒介変数 t の可視区間を絞り込む
  const clip = (p, q) => {
    if (p === 0) return q >= 0; // 境界と平行。外側なら交差しない
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  return (
    clip(-dx, x1 - rect.left) &&
    clip(dx, rect.right - x1) &&
    clip(-dy, y1 - rect.top) &&
    clip(dy, rect.bottom - y1)
  );
}

export async function drawCanvasGraph({
  ctx,
  dataPoints,
  maxScrollWidth,
  canvasHeight,
  hourStepWidth,
  graphPaddingLeft,
  shouldAbort = () => false,
}) {
  if (!ctx) return;

  const iconImages = await Promise.all(
    dataPoints.map((dp) =>
      loadMeteoconsIcon(getWeatherIcon(dp.weathercode, dp.precipitation, dp.hour)),
    ),
  );

  if (shouldAbort()) return;
  ctx.clearRect(0, 0, maxScrollWidth, canvasHeight);

  const paddingLeft = graphPaddingLeft;
  const graphHeight = 150;
  const startY = 40;
  const temps = dataPoints.map((dp) => dp.surfaceTemp);
  // 氷点下の日は、点と下の時刻の文字が重ならないように下限を下げる(0℃以上の日は-5℃のまま)
  const minTemp = Math.min(-5, Math.floor(Math.min(...temps)) - 5);
  // 上限は表示する予報の最高値に合わせる(冬は線が寝ないように、夏は点がはみ出さないように)。
  // 25℃の「注意」の線が見えるように、30℃より下げない
  const maxTemp = Math.max(30, Math.ceil((Math.max(...temps) + 5) / 10) * 10);
  const tempRange = maxTemp - minTemp;

  const getCanvasY = (temp) => {
    const ratio = (temp - minTemp) / tempRange;
    return startY + graphHeight - ratio * graphHeight;
  };

  const bandColors = [
    "rgba(16, 185, 129, 0.05)",
    "rgba(250, 204, 21, 0.08)",
    "rgba(249, 115, 22, 0.05)",
    "rgba(225, 29, 72, 0.05)",
  ];

  ctx.fillStyle = bandColors[0];
  ctx.fillRect(
    0,
    getCanvasY(SURFACE_TEMP_SAFE_MAX),
    maxScrollWidth,
    getCanvasY(minTemp) - getCanvasY(SURFACE_TEMP_SAFE_MAX),
  );
  ctx.fillStyle = bandColors[1];
  ctx.fillRect(
    0,
    getCanvasY(SURFACE_TEMP_CAUTION_MAX),
    maxScrollWidth,
    getCanvasY(SURFACE_TEMP_SAFE_MAX) - getCanvasY(SURFACE_TEMP_CAUTION_MAX),
  );
  ctx.fillStyle = bandColors[2];
  ctx.fillRect(
    0,
    getCanvasY(SURFACE_TEMP_DANGER_MAX),
    maxScrollWidth,
    getCanvasY(SURFACE_TEMP_CAUTION_MAX) - getCanvasY(SURFACE_TEMP_DANGER_MAX),
  );
  ctx.fillStyle = bandColors[3];
  ctx.fillRect(0, 0, maxScrollWidth, getCanvasY(SURFACE_TEMP_DANGER_MAX));

  ctx.strokeStyle = "rgba(226, 232, 240, 0.8)";
  ctx.lineWidth = 1;
  ctx.font = "bold 9px sans-serif";
  // 氷点下の日は、下の端まで(-10℃、-20℃…)描く
  const lowestTick = Math.ceil(minTemp / 10) * 10;
  const ticks = Array.from(
    { length: (maxTemp - lowestTick) / 10 + 1 },
    (_, i) => lowestTick + i * 10,
  );
  // 目盛りの文字は、各日の左端に描く(タブで先の日に移っても読めるように)
  const tickLeft = 14; // 日の境目の縦線(左端から9px)より右
  const dayWidth = 24 * hourStepWidth;
  const dayCount = Math.ceil(dataPoints.length / 24);
  let tickColumnRight = 0; // 日の左端から、目盛りの文字の右端まで
  ticks.forEach((t) => {
    const y = getCanvasY(t);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(maxScrollWidth, y);
    ctx.stroke();

    tickColumnRight = Math.max(tickColumnRight, tickLeft + ctx.measureText(`${t}℃`).width);
  });

  for (let i = 0; i < dataPoints.length; i++) {
    if (shouldAbort()) return;
    const dp = dataPoints[i];
    const x = paddingLeft + i * hourStepWidth;

    ctx.strokeStyle = "rgba(241, 245, 249, 0.9)";
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, startY + graphHeight);
    ctx.stroke();

    if (dp.isCurrent) {
      ctx.fillStyle = "rgba(249, 115, 22, 0.08)";
      ctx.fillRect(x - hourStepWidth / 2, 0, hourStepWidth, canvasHeight);
    }

    ctx.fillStyle = "rgba(100, 116, 139, 1)";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    const hourLabelY = startY + graphHeight + 10;
    ctx.fillText(`${dp.hour}:00`, x, hourLabelY);

    const iconImage = iconImages[i];
    if (iconImage) {
      const iconSize = 24;
      const iconX = x - iconSize / 2;
      const iconY = hourLabelY + 6;
      ctx.drawImage(iconImage, iconX, iconY, iconSize, iconSize);
    }

    if (dp.weatherLabel) {
      ctx.fillStyle = "rgba(71, 85, 105, 1)";
      ctx.font = "bold 9px sans-serif";
      ctx.fillText(dp.weatherLabel, x, hourLabelY + 38);
    }

    if (dp.isCurrent) {
      ctx.fillStyle = "rgba(249, 115, 22, 1)";
      ctx.font = "bold 8px sans-serif";
      ctx.fillText("現在", x, startY - 22);
    }

    // 日の境目。23時と0時の中間に引く
    if (dp.dayLabel) {
      const dayLeft = x - hourStepWidth / 2;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.9)";
      ctx.beginPath();
      ctx.moveTo(dayLeft, 0);
      ctx.lineTo(dayLeft, canvasHeight);
      ctx.stroke();
      ctx.fillStyle = "rgba(51, 65, 85, 1)";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(dp.dayLabel, dayLeft + 7, 12);
    }
  }

  ctx.beginPath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(71, 85, 105, 0.85)";

  for (let i = 0; i < dataPoints.length; i++) {
    if (shouldAbort()) return;
    const dp = dataPoints[i];
    const x = paddingLeft + i * hourStepWidth;
    const y = getCanvasY(dp.surfaceTemp);
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();

  // 目盛りの文字は折れ線の後に描く。日の境目では線が文字の裏を通るので、白で縁取る
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(248, 250, 252, 0.95)";
  ctx.fillStyle = "rgba(100, 116, 139, 1)";
  for (const t of ticks) {
    for (let day = 0; day < dayCount; day++) {
      const left = day * dayWidth + tickLeft;
      ctx.strokeText(`${t}℃`, left, getCanvasY(t) - 4);
      ctx.fillText(`${t}℃`, left, getCanvasY(t) - 4);
    }
  }

  for (let i = 0; i < dataPoints.length; i++) {
    if (shouldAbort()) return;
    const dp = dataPoints[i];
    const x = paddingLeft + i * hourStepWidth;
    const y = getCanvasY(dp.surfaceTemp);

    ctx.fillStyle = dp.meta.chartColor;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "bold 10px sans-serif";
    const label = `${roundForDisplay(dp.surfaceTemp).toFixed(1)}°`;
    const labelWidth = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(15, 23, 42, 1)";

    // ラベルは基本マーカーの真上に置く。ただし路面温度が急変する時間帯では
    // 隣接する折れ線がラベルを横切るため、交差しない候補位置を順に探す。
    // 左端は常に目盛りラベル欄の右外へ clamp する。
    const labelGap = 4;
    const minLeft = Math.floor(i / 24) * dayWidth + tickColumnRight + labelGap;
    const aboveBaseline = y - 10;
    const belowBaseline = y + 18;

    // 真上(中央) → 上・左寄せ(右へ急上昇時) → 上・右寄せ(左から急降下時)
    const aboveCandidates = [
      x - labelWidth / 2,
      x - labelGap - labelWidth,
      x + labelGap,
    ].map((left) => ({ left: Math.max(left, minLeft), baseline: aboveBaseline }));

    const candidates = [...aboveCandidates];
    // 真下(谷)への退避は、グラフ枠(この下は時刻ラベル欄)を突き抜けないときだけ許可する。
    // 上側の候補はこの制限を受けない(路面が氷点下でも衝突回避を効かせるため)。
    if (belowBaseline + LABEL_DESCENT <= startY + graphHeight) {
      candidates.push({
        left: Math.max(x - labelWidth / 2, minLeft),
        baseline: belowBaseline,
      });
    }

    const neighborSegments = [];
    if (i > 0) {
      neighborSegments.push([
        x - hourStepWidth,
        getCanvasY(dataPoints[i - 1].surfaceTemp),
      ]);
    }
    if (i < dataPoints.length - 1) {
      neighborSegments.push([
        x + hourStepWidth,
        getCanvasY(dataPoints[i + 1].surfaceTemp),
      ]);
    }

    const isClear = (c) => {
      const rect = {
        left: c.left,
        right: c.left + labelWidth,
        top: c.baseline - LABEL_ASCENT,
        bottom: c.baseline + LABEL_DESCENT,
      };
      return neighborSegments.every(
        ([nx, ny]) => !segmentIntersectsRect(x, y, nx, ny, rect),
      );
    };

    // どの候補も交差する場合は従来どおり真上(中央)にフォールバックする
    const placement = candidates.find(isClear) ?? aboveCandidates[0];

    ctx.textAlign = "left";
    ctx.fillText(label, placement.left, placement.baseline);
  }
}
