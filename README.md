<p align="center"><img src="docs/images/logo.png" alt="Comic Camera" width="240" /></p>

# Comic Camera

漫画やアメコミ風の静止画に、**音楽に合わせたカメラワーク**（パン・ズーム・回転）を付けて、ミュージックビデオのような**動画**に書き出すブラウザのツールです。

インストールはいりません。HTML ファイルを1つ Chrome で開くだけで動きます。画像と音源はブラウザの中だけで扱い、外へ送りません。

**▶ [デモを開く](https://doctor0siki.github.io/CommicCamera/)**（そのまま遊べます。手元の漫画の画像と BGM を開いてください。ファイルはどこにも送られません）

![Comic Camera の画面](docs/images/overview.png)

## こんなふうに使えます

1. 漫画の画像を開く（長い曲なら、2枚目以降を右へつなげる）
2. BGM を開いて「拍を自動で検出」を押す。波形の上に、曲の拍に合った線が出る
3. 画像の映したい場所をクリックして「地点」を置く。地点から地点へカメラが動く
4. 地点ごとに拡大率・回転・止まる時間・動く時間・緩急を調整する
5. プレビューで確かめて、MP4（使えなければ WebM）に書き出す

| カメラ経路と地点                   | 地点の調整                             |
| ---------------------------------- | -------------------------------------- |
| ![カメラ経路](docs/images/map.png) | ![地点のパネル](docs/images/point.png) |

![BGM の波形と拍](docs/images/timeline.png)

## できること

- **カメラワーク**：パン・ズーム（3000% まで）・回転（1回転以上も）、動きの緩急（スムーズ・一定速度・瞬間切替など）、経路のカーブ
- **横の動画と縦の動画**：横 16:9 と、YouTube ショートなど向けの縦 9:16 を選べる。青い枠・プレビュー・書き出しが向きに合わせて変わる
- **音楽に合わせる**：曲の拍の自動検出（頭の無音やテンポの揺れにもついていく）、波形と拍の線の表示（拡大・縮小）、スロー再生、拍に合わせたクリック音、地点の時刻を拍に吸い付ける（クオンタイズ）
- **編集しやすさ**：1つの地点の時間を変えても、ほかの地点の時刻は動かない。キーフレーム一覧で数値を直接書き換えられる。元に戻す／やり直す
- **画像をつなぐ**：2枚目以降の画像を右どなりにつなぎ、1枚の大きな絵としてカメラを動かせる
- **保存と書き出し**：作業をプロジェクトファイルに保存。720p／1080p／4K（縦なら 720×1280／1080×1920／2160×3840）、24／30／60fps で書き出し

使い方の詳細は **[説明書（docs/manual.md）](docs/manual.md)** にまとめています。

## はじめかた

```bash
npm install
npm run build        # dist/ComicCamera.html ができる
```

`dist/ComicCamera.html` を Chrome で開けば使えます（ダブルクリックで開いて OK）。

GitHub の Actions の実行結果から、ビルド済みの `ComicCamera.html` を「ComicCamera」という名前でダウンロードすることもできます。

## 開発する

Node.js 20 以上が必要です。素の HTML・CSS・JavaScript（ES Modules）で書いていて、フレームワークは使っていません。

```bash
npm install
npx playwright install chromium   # 初回だけ
npm run dev                       # http://127.0.0.1:3000/
```

| コマンド              | 内容                                  |
| --------------------- | ------------------------------------- |
| `npm run format`      | Prettier で整形                       |
| `npm run lint`        | 整形の確認と ESLint                   |
| `npm test`            | 単体テスト（Vitest）                  |
| `npm run test:e2e`    | 画面のテスト（Playwright）            |
| `npm run build`       | 配布用の1ファイル版を作る             |
| `npm run check`       | 上の全部（CI と同じ）                 |
| `npm run screenshots` | README と説明書の画面の写真を撮り直す |

| 文書                                         | 中身                         |
| -------------------------------------------- | ---------------------------- |
| [docs/manual.md](docs/manual.md)             | 使う人向けの説明書           |
| [docs/spec.md](docs/spec.md)                 | 仕様（今の動き）             |
| [docs/architecture.md](docs/architecture.md) | コードの構成                 |
| [AGENTS.md](AGENTS.md)                       | 開発のルール（人と AI 共通） |

ブランチは `master`（リリース）・`develop`（統合）です。作業ブランチから develop へ PR を出してください。

## 素材について

制作に使う画像・音源・プロジェクトファイル（`*.json`）・書き出した動画は **リポジトリに入れません**。手元では `samples/`（git の管理外）に置いてください。

テストに使う画像と音声は、テストの中でその場で作ります。README と説明書の写真（`docs/images/`）も、`npm run screenshots` が描いた見本の漫画とクリック音で撮っています。

## 作品を見せてください

Comic Camera で動画を作ったら、もしよければ教えてください。作者の励みになります。

- 気が向いたら、[作品の広場（Show and tell）](https://github.com/doctor0siki/CommicCamera/discussions/categories/show-and-tell)に、動画の URL や感想をひとこと書いてもらえるとうれしいです
- SNS に載せるときに `#ComicCamera` を付けてもらえたら、見に行きます

公開するときは、使った漫画・イラスト・曲の作者の決まり（二次創作や動画への利用が許されているか）を確かめてください。

## ライセンス

[MIT License](LICENSE)
