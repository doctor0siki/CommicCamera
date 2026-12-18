// 配布用の1ファイル版を作る：dist/ComicCamera.html（file:// で直接開いても動く）
// あわせて起動ランチャー（launch.py・Start.command）を dist/ にコピーする
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, chmodSync } from 'node:fs';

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
replaceOnce(/<link rel="stylesheet" href="css\/style\.css"\s*\/?>/, `<style>\n${css}</style>`);
replaceOnce(
  /<script type="module" src="js\/main\.js"><\/script>/,
  `<script>\n${js.replace(/<\/script/gi, '<\\/script')}</script>`,
);

writeFileSync('dist/ComicCamera.html', html);
for (const f of ['launch.py', 'Start.command', 'README.txt']) copyFileSync(`tools/launcher/${f}`, `dist/${f}`);
chmodSync('dist/Start.command', 0o755);
console.log(`dist/ComicCamera.html（${(html.length / 1024).toFixed(1)} KB）`);
