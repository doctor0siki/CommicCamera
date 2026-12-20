# 構成

## ファイル

```
index.html            画面の骨組み（開発用。css/ と js/ を読み込む）
css/style.css         見た目（色・余白などのトークンは :root にまとめ、Canvas の色もここから読む）
images/icon.png       タブのアイコン（ロゴ。README のロゴは docs/images/logo.png）
images/logo.png       左上のロゴ
js/
  main.js             起動：各パネルの操作をつなぐ
  state.js            編集中の状態（state）と BGM の状態（audio）
  dom.js              $()・お知らせ（トースト）と警告
  app.js              画面全体の描き直し（sync）・再生・シーク・時刻の計算の入口
  render.js           Canvas の描画（プレビュー・地図・波形）
  audio.js            BGM の読み込みと再生
  metronome.js        クリック音
  history.js          Undo / Redo
  core/               DOM に触れない計算（単体テストの対象）
    camera.js         地点・緩急・補間・カメラ・時刻
    sheet.js          画像を右へつないだ絵の大きさ・地点の付け替え
    click.js          クリック音の音色と大きさ（音量 0〜100%）
    beats.js          拍の並び（BPM と1拍目・検出した拍）とクオンタイズの格子
    beattrack.js      音から拍の時刻を見つける（立ち上がりの強さ → テンポ → 動的計画法）
    view.js           波形の見える範囲（拡大・縮小の倍率・再生位置を追いかける）
    project.js        プロジェクトファイルの作成と読み込み
    formats.js        書き出し形式
    peaks.js          波形の最大値
    util.js           clamp・val
  ui/                 パネルごとの操作
    map.js            地図（クリック・ドラッグ・ホイール）
    keyframes.js      キーフレーム一覧と地点設定
    timeline.js       再生操作・再生速度・BGM・波形（拡大・縮小）・拍（自動検出・BPM・1拍目）・クリック音
    files.js          画像の開く・つなぐ・差し替え、プロジェクトの保存と読込
    export.js         動画の書き出し（ダイアログ）
    shortcuts.js      キーボード操作
tools/
  serve.mjs           開発・テスト用のサーバー（127.0.0.1 のみ）
  build.mjs           配布用の1ファイル版を作る
  screenshots.mjs     README・説明書の画面の写真を撮る
tests/
  unit/               Vitest（js/core の計算）
  e2e/                Playwright（画面の操作）
docs/                 仕様書・この文書
```

## データの流れ

1. 操作（ui/*）が `state` を書き換える
2. `sync()`（app.js）が `state` から画面全体を描き直し、Undo の履歴を記録する
3. 再生中は `requestAnimationFrame` ごとに `at(t)` でカメラを求め、プレビューと地図を描く

- `state` は `import { state } from './state.js'` で共有し、`state.points = …` のように書き換える
- 時刻・カメラの計算は `core/camera.js` の純粋な関数。画面側は `app.js` の `at()`・`startTimeOf()`・`cameraOf()` から使う
- BPM・地点間隔などの設定は、今は入力欄の値をそのまま使っている（`bpmValue()`・`beatInterval()`）

## モジュールの循環

`app.js` と `ui/*`・`render.js`・`audio.js` は互いに import し合っている（`sync()` が全パネルを描き、各パネルが `sync()` を呼ぶため）。
ES Modules では、関数を**呼ぶのが読み込みの後**なら問題ない。モジュールの一番上（読み込み時に動く場所）で他のモジュールの関数を呼ばないこと。

## 配布

`npm run build` で `dist/ComicCamera.html`（CSS と JS、タブのアイコンと左上のロゴを埋め込んだ1ファイル）を作る。`file://` で直接開いても動く。
