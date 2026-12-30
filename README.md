# にくきゅう天気予報

アスファルト路面の温度を予測し、犬の肉球を守るためのシンプルなWebアプリです。  
Open-Meteoの気象データと位置情報を使って、現在地や指定した地点周辺の路面温度と7日分の予報を表示します。

## 特徴

- 現在地のGPS取得に対応
- GPSが使えない場合はIPベースの位置推定にフォールバック
- 市区町村や地名を検索して、現在地以外の予報を表示(選んだ場所はブラウザに保存)
- 3段階以上の危険度で路面温度を判定。寒い時は「凍結注意」「冷え込み」も表示
- 今日を含む7日分の時間別タイムラインとグラフを表示（3日より先は目安）

## アスファルト路面温度の計算ロジック
路面予測温度(℃) = `max( 気温 ＋ ［ (日射量 × 0.85 × 0.70 － 100) / 総合熱伝達率 ］× (1 － 降水抑制率), min(気温, 10) )`

詳細
- 純放射量：アスファルト日射吸収率 0.85 / 有効表面蓄熱率 0.70
- 対流・放射熱伝達：Jürgesの式 [5.6 + 3.9 × 風速] + 放射伝達係数 [5.0]
- 長波放射冷却：大気への実効放射量として定数 100 W/m² を減算
- 降水抑制：降水量(mm/h) ÷ 20 を0〜1にクランプした値。蒸発潜熱・水膜により
  路面が外気温に近づく効果の簡易近似で、20mm/h以上（激しい雨）でほぼ気温相当になる
- 寒い時の下限：路面温度は気温（気温が10℃を超える時は10℃）を下回らない。米国の道路気象観測（[Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/request/rwis/fe.phtml?network=IA_RWIS)、アイオワ州18地点・メリーランド州6地点、2026年1〜2月）では、日射0の時間の路面は気温より平均0.4〜1.1℃高く、下限がない式は5.7〜6.8℃低く出ていた。車道の値で、日本の歩道の実測ではない。[寒地土木研究所の国道の早朝実測](https://www.hkd.mlit.go.jp/ky/ki/chousei/ud49g70000003pgt-att/splaat000001xpi0.pdf)では、路面が気温より約3℃低い結果もある

## 寒い時の表示
路面の計算値が25℃以下の時、次の順で判定する（25℃超は暑さの判定が先）。日陰は日向の計算値より冷たいため、気温を使う。

| 表示 | 条件 |
|---|---|
| 凍結注意 | 気温3℃以下で、直近24時間に雨か雪があるか、気温と露点の差が2℃以内 |
| 冷え込み | 上に当たらず、気温0℃以下 |

- 3℃：[寒地土木研究所の国道の早朝実測](https://www.hkd.mlit.go.jp/ky/ki/chousei/ud49g70000003pgt-att/splaat000001xpi0.pdf)の式では、気温約3.3℃で路面が0℃になる。
- 露点との差2℃：[ウェザーニューズの無降水凍結の予測手法](http://www.thr.mlit.go.jp/yukimirai_shinjyou/assets/doc/06.pdf)（民間の手法で、行政の基準ではない）。
- 24時間：根拠のない仮の値。
- 融雪剤と足の手入れ：[ASPCA](https://www.aspca.org/pet-care/general-pet-care/cold-weather-safety-tips)、[Pet Poison Helpline](https://www.petpoisonhelpline.com/uncategorized/really-safe-ice-melt/)、[PetMD](https://www.petmd.com/dog/general-health/tips-for-walking-your-dog-in-the-winter)、[国総研資料第412号](https://www.nilim.go.jp/lab/bcg/siryou/tnn/tnn0412pdf/ks0412008.pdf)。
- 肉球が傷む路面温度の数値は、文献で見つかっていない。

## 技術構成

- HTML
- JavaScript (ES Modules)
- Tailwind CSS
- Lucide Icons

## 主要ファイル

- `index.html` - 画面本体(マークアップ)
- `src/main.js` - アプリ起点(位置情報取得・API呼び出し・ドラッグ操作などの制御)
- `src/services/` - 位置情報・天気API取得
- `src/render/` - カードやタイムライン描画
- `src/utils/` - 日時・温度・位置ラベルの計算
- `src/canvas/` - グラフ描画

## テスト

```bash
npm test
```

## 注意

- 位置情報はブラウザの許可が必要です。
- 予測値は参考情報で、実際の路面温度とは差が出る場合があります。