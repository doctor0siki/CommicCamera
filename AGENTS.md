# AGENTS.md — Comic Camera の開発ルール（人と AI 共通）

## まず読むもの

- 仕様：[docs/spec.md](docs/spec.md)（今の動き。動きを変えるなら先にここを直す）
- 構成：[docs/architecture.md](docs/architecture.md)

## 守ること

1. **素材をコミットしない。** 画像・音源・動画・プロジェクトファイル（`*.json`）は `.gitignore` で外してある。
   他社の作品（二次創作を含む）や曲を、コード・テスト・文書に埋め込まない。テスト用の画像と音声は `tests/e2e/media.js` で生成する
2. **フレームワークを入れない。** 素の HTML・CSS・JavaScript（ES Modules）で書く。開発用の道具（Prettier・ESLint・Vitest・Playwright・esbuild）以外の依存を足すときは相談する
3. **外部へ通信しない。** CDN・解析・フォントの読み込みも含めて、画像・音源を外へ出さない作りを保つ
4. **動きを変えるときはテストを先に書く。** 期待する動きのテストを書いて失敗を確かめてから直す。リファクタリングではテストを変えない
5. **`master` に直接入れない。** 作業ブランチ → `develop` への PR。`master` へは develop からのリリース PR だけ

## コードの決まり

- 状態は `js/state.js` の `state`・`audio` に置く。新しいグローバル変数を作らない
- DOM に触れない計算は `js/core/` に置き、Vitest で単体テストを書く
- 画面の描き直しは `sync()`（`js/app.js`）に任せる。状態を変えたら `sync()` を呼ぶ
- モジュールの一番上で他のモジュールの関数を呼ばない（循環 import があるため。`docs/architecture.md` 参照）
- 画面の文言は日本語。要素の `id` は E2E テストが使っているので、変えるならテストも直す

## 確かめ方

```bash
npm run check     # 整形・ESLint・単体テスト・ビルド・E2E（CI と同じ）
npm run dev       # http://127.0.0.1:3000/ で目で見る
```

UI を変えたときは、実際にブラウザで開いて目で確かめる（テストが通るだけで終わりにしない）。
