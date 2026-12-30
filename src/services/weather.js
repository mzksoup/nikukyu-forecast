import { FORECAST_DAYS } from "../constants.js";
import { trimPastHours } from "../utils/forecast.js";
import { fetchJsonWithTimeout } from "../utils/network.js";

export async function fetchWeatherForecast(lat, lon) {
  // past_days=1: 今日の早朝も「直近24時間の雨雪」を判定できるように、前日分も取る(取得直後に取り除く)
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,shortwave_radiation,wind_speed_10m,relative_humidity_2m,dew_point_2m,precipitation,weather_code&hourly=temperature_2m,shortwave_radiation,wind_speed_10m,dew_point_2m,precipitation,weather_code&timezone=Asia%2FTokyo&forecast_days=${FORECAST_DAYS}&wind_speed_unit=ms&past_days=1`;

  let lastError = null;
  let retryDelay = 1000;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return trimPastHours(await fetchJsonWithTimeout(url, 4000));
    } catch (error) {
      lastError = error;
      if (attempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, retryDelay));
      retryDelay *= 2;
    }
  }

  const error = new Error(
    "気象予測データのロードに失敗しました。接続状態をご確認ください。",
  );
  error.cause = lastError;
  throw error
}
