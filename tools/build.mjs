// 配布用の1ファイル版を作る：dist/ComicCamera.html（file:// で直接開いても動く）
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

mkdirSync('dist', { recursive: true });

const { outputFiles } = await build({
  entryPoints: ['js/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false,
  legalComments: 'none',
});
const js = outputFiles[0].text;
const css = readFileSync('css/style.css', 'utf8');
let html = readFileSync('index.html', 'utf8');

const replaceOnce = (pattern, replacement) => {
  if (!pattern.test(html)) throw new Error(`index.html に ${pattern} が見つかりません`);
  html = html.replace(pattern, () => replacement);
};
const style = `\n${css}`,
  script = `\n${js.replace(/<\/script/gi, '<\\/script')}`;
replaceOnce(/<link rel="stylesheet" href="css\/style\.css"\s*\/?>/, `<style>${style}</style>`);
replaceOnce(/<script type="module" src="js\/main\.js"><\/script>/, `<script>${script}</script>`);
// タブのアイコン（ロゴ）も data: で埋め込む（file:// では別のファイルを読めないため）
const icon = readFileSync('images/icon.png').toString('base64');
replaceOnce(/href="images\/icon\.png"/, `href="data:image/png;base64,${icon}"`);

// 埋め込んだ JS と CSS だけを、中身のハッシュで許す（'unsafe-inline' は使わない）。
// file:// では 'self' が効かないので、画像・音声は data: と blob: だけを許す
const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
replaceOnce(/script-src 'self'; style-src 'self';/, `script-src ${hash(script)}; style-src ${hash(style)};`);

writeFileSync('dist/ComicCamera.html', html);
console.log(`dist/ComicCamera.html（${(html.length / 1024).toFixed(1)} KB）`);
