export const CANVAS_HEIGHT = 260;
export const HOUR_STEP_WIDTH = 70;
// 目盛りラベル欄(0℃〜60℃の文字幅)と最初の点(マーカー含む)が重ならないだけの余白が必要
export const GRAPH_PADDING_LEFT = 44;

// 路面温度の危険度境界(℃)。安全/注意/危険/絶対NGの4段階を分ける値で、
// 状態判定(temperature.js。カード文字色はその判定結果に従う)・グラフ背景帯(graph.js)が
// 同じ境界を参照する
export const SURFACE_TEMP_SAFE_MAX = 25;
export const SURFACE_TEMP_CAUTION_MAX = 35;
export const SURFACE_TEMP_DANGER_MAX = 45;

// 冬の判定。3℃は寒地土木研究所の国道の実測(気温約3.3℃で路面0℃)に合わせて安全側に取った
export const FREEZE_AIR_MAX = 3;
// 気温と露点の差がこれ以下なら霜が出やすい(ウェザーニューズの無降水凍結の予測手法)
export const FROST_SPREAD_MAX = 2;

// 予報を表示する日数(今日を含む)
export const FORECAST_DAYS = 7;

// 画面に戻った時、前の取得からこれ以上たっていたら天気を取り直す
export const REFETCH_AFTER_MS = 60 * 60 * 1000;
