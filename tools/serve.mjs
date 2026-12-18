// 開発・テスト用の静的ファイルサーバー（127.0.0.1 だけで受け付ける）
//   node tools/serve.mjs [--port 3000] [--root .]
// 環境変数 COMIC_CAMERA_BGM に音声ファイルのパスを入れると、/default-bgm で配る（起動時の自動読込用）
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, extname, sep, basename } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const port = Number(opt('port', 3000));
const root = resolve(opt('root', '.'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function send(res, file, extraHeaders = {}) {
  let st;
  try {
    st = statSync(file);
  } catch {
    return notFound(res);
  }
  if (!st.isFile()) return notFound(res);
  res.writeHead(200, {
    'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  createReadStream(file).pipe(res);
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end();
  }
  // DNS リバインディング対策：自分あての Host 以外は断る
  const host = req.headers.host;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    res.writeHead(403);
    return res.end();
  }
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  if (path.endsWith('/default-bgm')) {
    const bgm = process.env.COMIC_CAMERA_BGM;
    if (!bgm) return notFound(res);
    return send(res, resolve(bgm), {
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(basename(bgm))}`,
    });
  }
  // .git や .env などドットで始まるものは配らない
  if (path.split('/').some((seg) => seg.startsWith('.'))) return notFound(res);
  const file = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
  if (file !== root && !file.startsWith(root + sep)) return notFound(res);
  send(res, file);
}).listen(port, '127.0.0.1', () => {
  console.log(`Comic Camera: http://127.0.0.1:${port}/`);
});
