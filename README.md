# Comic Camera

漫画・アメコミ風の静止画1枚に、音楽に合わせたカメラワーク（パン・ズーム・回転）を付けて、動画に書き出すブラウザのツール。
画像と音源はブラウザの中だけで処理し、外部へ送信しません。

- 画像をクリックしてカメラの地点（キーフレーム）を置き、拡大率・回転・停止時間・移動時間・緩急を設定
- BGM の波形と BPM の拍線を見ながらタイミングを合わせる
- MP4（非対応なら WebM）で書き出し。720p／1080p／4K、24／30／60fps

詳しい仕様は [docs/spec.md](docs/spec.md)、コードの構成は [docs/architecture.md](docs/architecture.md)。

## 使う

```bash
npm install
npm run build        # dist/ComicCamera.html ができる
```

- `dist/ComicCamera.html` を Chrome で直接開けば使えます
- 既定の BGM を自動で読み込ませたいときは、起動ランチャーを使います

  ```bash
  python3 dist/launch.py ~/Music/bgm.m4a
  ```

## 開発する

Node.js 20 以上が必要です。

```bash
npm install
npx playwright install chromium   # 初回だけ
npm run dev                       # http://127.0.0.1:3000/ （COMIC_CAMERA_BGM=音声ファイル で既定 BGM）
```

| コマンド           | 内容                       |
| ------------------ | -------------------------- |
| `npm run format`   | Prettier で整形            |
| `npm run lint`     | 整形の確認と ESLint        |
| `npm test`         | 単体テスト（Vitest）       |
| `npm run test:e2e` | 画面のテスト（Playwright） |
| `npm run build`    | 配布用の1ファイル版を作る  |
| `npm run check`    | 上の全部（CI と同じ）      |

ブランチは `main`（リリース）・`develop`（統合）。作業ブランチから develop へ PR を出します。

## 素材について

制作に使う画像・音源・プロジェクトファイル（`*.json`）・書き出した動画は **リポジトリに入れません**。
手元では `samples/`（git の管理外）に置いてください。テストに使う画像と音声は、テストの中でその場で作ります。
