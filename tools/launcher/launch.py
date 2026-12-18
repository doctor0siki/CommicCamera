"""Comic Camera の起動ランチャー。

同じフォルダの ComicCamera.html を 127.0.0.1 だけで配り、Chrome で開く。
既定の BGM を自動で読み込ませたいときは、音声ファイルを指定する。

    python3 launch.py [音声ファイル] [--no-browser]
    COMIC_CAMERA_BGM=/path/to/bgm.m4a python3 launch.py
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote
import mimetypes, os, shutil, subprocess, sys

ROOT = Path(__file__).resolve().parent
HTML = ROOT / 'ComicCamera.html'
args = [a for a in sys.argv[1:] if not a.startswith('--')]
BGM = Path(args[0] if args else os.environ.get('COMIC_CAMERA_BGM', '')).expanduser() if (args or os.environ.get('COMIC_CAMERA_BGM')) else None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        # DNS リバインディング対策：自分あての Host 以外は断る
        if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
            self.send_error(403)
            return
        if self.path in ('/', '/ComicCamera.html'):
            self.send_file(HTML, 'text/html; charset=utf-8')
        elif self.path == '/default-bgm' and BGM:
            mime = mimetypes.guess_type(BGM.name)[0] or 'application/octet-stream'
            self.send_file(BGM, mime, {'Content-Disposition': f"inline; filename*=UTF-8''{quote(BGM.name)}"})
        else:
            self.send_error(404)

    def send_file(self, file, mime, extra=None):
        try:
            f = file.open('rb')
        except OSError:
            self.send_error(404)
            return
        with f:
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(os.fstat(f.fileno()).st_size))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            try:
                shutil.copyfileobj(f, self.wfile)
            except (BrokenPipeError, ConnectionResetError):
                pass


with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
    url = f'http://127.0.0.1:{server.server_port}/'
    print('Comic Camera:', url)
    print('既定のBGM:', BGM if BGM else '（指定なし）')
    print('Ctrl+C で終了', flush=True)
    if '--no-browser' not in sys.argv:
        try:
            if subprocess.call(['open', '-a', 'Google Chrome', url]) != 0:
                subprocess.call(['open', url])
        except OSError:
            pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
