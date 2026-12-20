// README と説明書（docs/manual.md）に載せる画面の写真を撮り直す：npm run screenshots
// 写す漫画はこのスクリプトが描くオリジナルの見本、音源は拍のわかるクリック音。素材ファイルは使わない
/* global document -- page.evaluate の中はブラウザで動く */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const PORT = 4180;
const OUT = 'docs/images';
mkdirSync(OUT, { recursive: true });

/** BPM 120 の4つ打ちに低い音を重ねた WAV（拍の位置が波形でわかる） */
function beatWav(seconds = 20, bpm = 120, rate = 22050) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  const beat = 60 / bpm;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const k = Math.floor(t / beat);
    const tb = t - k * beat; // 拍の頭からの時間
    const kick =
      Math.sin(2 * Math.PI * (60 + 90 * Math.exp(-tb * 30)) * tb) * Math.exp(-tb * 9) * (k % 4 === 0 ? 1 : 0.7);
    const pad = Math.sin(2 * Math.PI * 110 * t) * 0.12 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.25 * t));
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, kick * 0.8 + pad)) * 26000), 44 + i * 2);
  }
  return buf;
}

/** 見本の漫画ページ（見開き・5コマ）をブラウザの canvas で描いて PNG にする */
async function drawSample(page) {
  const dataUrl = await page.evaluate(() => {
    const W = 2400,
      H = 1350;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const panel = (x, y, w, h, draw) => {
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      draw(x, y, w, h);
      g.restore();
      g.lineWidth = 10;
      g.strokeStyle = '#111';
      g.strokeRect(x, y, w, h);
    };
    const person = (x, y, s, color, arm = 0) => {
      g.lineWidth = 9 * s;
      g.strokeStyle = '#111';
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, 48 * s, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#111';
      g.beginPath();
      g.arc(x - 16 * s, y - 6 * s, 6 * s, 0, Math.PI * 2);
      g.arc(x + 16 * s, y - 6 * s, 6 * s, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(x, y + 12 * s, 16 * s, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
      g.beginPath();
      g.moveTo(x, y + 48 * s);
      g.lineTo(x, y + 170 * s);
      g.moveTo(x, y + 80 * s);
      g.lineTo(x - 70 * s, y + (130 - arm) * s);
      g.moveTo(x, y + 80 * s);
      g.lineTo(x + 70 * s, y + (130 - arm * 2) * s);
      g.moveTo(x, y + 170 * s);
      g.lineTo(x - 50 * s, y + 260 * s);
      g.moveTo(x, y + 170 * s);
      g.lineTo(x + 50 * s, y + 260 * s);
      g.stroke();
    };
    const balloon = (x, y, w, h, tx, ty, text, size = 56) => {
      g.lineWidth = 7;
      g.strokeStyle = '#111';
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(x - w * 0.08, y + h * 0.42);
      g.lineTo(tx, ty);
      g.lineTo(x + w * 0.1, y + h * 0.4);
      g.fill();
      g.stroke();
      g.fillStyle = '#fff';
      g.fillRect(x - w * 0.09, y + h * 0.36, w * 0.18, h * 0.1);
      g.fillStyle = '#111';
      g.font = `bold ${size}px "Hiragino Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x, y);
    };
    const speedLines = (cx, cy, x, y, w, h, n = 90) => {
      g.strokeStyle = '#111';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        g.lineWidth = 2 + (i % 3) * 2;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * 230, cy + Math.sin(a) * 230);
        g.lineTo(cx + Math.cos(a) * 2000, cy + Math.sin(a) * 2000);
        g.stroke();
      }
    };
    const m = 40,
      gap = 30;
    // 1コマ目：夕焼けの街
    panel(m, m, 1400, 520, (x, y, w, h) => {
      const sky = g.createLinearGradient(0, y, 0, y + h);
      sky.addColorStop(0, '#ffb36b');
      sky.addColorStop(1, '#ffe3b0');
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      g.fillStyle = '#ff7a3d';
      g.beginPath();
      g.arc(x + 1050, y + 330, 120, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3b3f58';
      const bs = [180, 300, 220, 380, 260, 320, 200, 410, 240, 300, 190];
      bs.forEach((bh, i) => g.fillRect(x + i * 128, y + h - bh, 118, bh));
      g.fillStyle = '#ffd86b';
      bs.forEach((bh, i) => {
        for (let r = 0; r < Math.floor(bh / 60) - 1; r++)
          g.fillRect(x + i * 128 + 22, y + h - bh + 30 + r * 60, 26, 26);
      });
      g.fillStyle = '#111';
      g.font = 'bold 54px "Hiragino Sans", sans-serif';
      g.fillText('その日、街は静かだった。', x + 60, y + 100);
    });
    // 2コマ目：振り向く主人公
    panel(m + 1400 + gap, m, W - 2 * m - 1400 - gap, 520, (x, y, w, h) => {
      g.fillStyle = '#e8f1ff';
      g.fillRect(x, y, w, h);
      person(x + w / 2, y + 150, 1.15, '#ffd2a6', 20);
      balloon(x + 250, y + 110, 340, 150, x + 380, y + 190, 'ん…？');
    });
    // 3コマ目：何かが光る
    panel(m, m + 520 + gap, 760, H - 2 * m - 520 - gap, (x, y, w, h) => {
      g.fillStyle = '#20233a';
      g.fillRect(x, y, w, h);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = '#fff';
        g.fillRect(x + ((i * 137) % w), y + ((i * 89) % h), 4, 4);
      }
      g.fillStyle = '#7cf0ff';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2,
          r = i % 2 ? 60 : 150;
        g.lineTo(x + w / 2 + Math.cos(a) * r, y + h / 2 + Math.sin(a) * r);
      }
      g.fill();
      g.fillStyle = '#fff';
      g.font = 'bold 90px "Hiragino Sans", sans-serif';
      g.fillText('キラッ', x + 60, y + 140);
    });
    // 4コマ目：大ゴマ・集中線
    panel(m + 760 + gap, m + 520 + gap, 1000, H - 2 * m - 520 - gap, (x, y, w, h) => {
      g.fillStyle = '#fff6d6';
      g.fillRect(x, y, w, h);
      speedLines(x + w / 2, y + h / 2 - 20, x, y, w, h);
      g.fillStyle = '#fff6d6';
      g.beginPath();
      g.arc(x + w / 2, y + h / 2 - 20, 220, 0, Math.PI * 2);
      g.fill();
      person(x + w / 2, y + h / 2 - 160, 1.25, '#ffd2a6', 110);
      g.fillStyle = '#e03131';
      g.strokeStyle = '#111';
      g.lineWidth = 8;
      g.font = 'bold 150px "Hiragino Sans", sans-serif';
      g.strokeText('ドン!!', x + 40, y + 170);
      g.fillText('ドン!!', x + 40, y + 170);
    });
    // 5コマ目：決めゼリフ
    panel(m + 1760 + 2 * gap, m + 520 + gap, W - 2 * m - 1760 - 2 * gap, H - 2 * m - 520 - gap, (x, y, w, h) => {
      g.fillStyle = '#d9f7e8';
      g.fillRect(x, y, w, h);
      person(x + w / 2, y + 370, 0.9, '#ffd2a6', 60);
      balloon(x + w / 2, y + 150, 460, 200, x + w / 2 + 20, y + 300, '行こう！', 64);
    });
    return c.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

const server = spawn(process.execPath, ['tools/serve.mjs', '--port', String(PORT)], { stdio: 'ignore' });
try {
  // サーバーが応答するまで待つ（最大 10 秒）
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/index.html`)).ok) break;
    } catch {
      if (i >= 50) throw new Error(`127.0.0.1:${PORT} のサーバーが起動しません`);
    }
    await sleep(200);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);

  // 1. 開いたばかりの画面
  await page.screenshot({ path: `${OUT}/empty.png` });

  // 2. 漫画と BGM を開き、地点を置く
  const png = await drawSample(page);
  await page.locator('#imageFile').setInputFiles({ name: 'sample-comic.png', mimeType: 'image/png', buffer: png });
  await page.locator('#audioFile').setInputFiles({ name: 'sample-beat.wav', mimeType: 'audio/wav', buffer: beatWav() });
  await page.locator('#audioName').getByText('sample-beat.wav').waitFor();
  const map = await page.locator('#map').boundingBox();
  const click = (fx, fy) => page.mouse.click(map.x + map.width * fx, map.y + map.height * fy);
  const spots = [
    [0.3, 0.25],
    [0.78, 0.25],
    [0.18, 0.72],
    [0.53, 0.72],
    [0.88, 0.72],
  ];
  for (const [fx, fy] of spots) {
    await click(fx, fy);
    await sleep(150);
  }
  // 地点ごとに拡大率と回転を変える
  const tune = async (row, zoom, rot) => {
    await page.locator('#points tr').nth(row).click();
    await page.locator('#zoomN').fill(String(zoom));
    await page.locator('#zoomN').press('Enter');
    await page.locator('#rotationN').fill(String(rot));
    await page.locator('#rotationN').press('Enter');
  };
  await tune(0, 120, 0);
  await tune(1, 260, -8);
  await tune(2, 220, 0);
  await tune(3, 160, 6);
  await tune(4, 280, 0);
  await page.locator('#points tr').nth(3).click();
  // キーフレーム一覧は先頭から見せ、お知らせが消えるのを待つ
  await page.locator('.map-panel .tablewrap').evaluate((el) => (el.scrollTop = 0));
  await page.waitForFunction(() => !document.querySelector('#status').classList.contains('show'), null, {
    timeout: 15_000,
  });
  await sleep(300);

  // 3. 全体の画面と、部品ごとの写真
  await page.screenshot({ path: `${OUT}/overview.png` });
  await page.locator('.map-panel').screenshot({ path: `${OUT}/map.png` });
  await page.locator('#panePoint').screenshot({ path: `${OUT}/point.png` });
  // 地点のパネルの下半分（タイミングと動き）はパネルの中でスクロールして写す
  await page.locator('#hold').evaluate((el) => el.closest('fieldset').scrollIntoView({ block: 'start' }));
  await page.locator('#panePoint').screenshot({ path: `${OUT}/point-timing.png` });
  await page.locator('#paneAudio').screenshot({ path: `${OUT}/audio.png` });
  await page.locator('section:has(#timelineTitle)').screenshot({ path: `${OUT}/timeline.png` });
  await page.locator('#previewPanel').screenshot({ path: `${OUT}/preview.png` });

  // 縦 9:16（ショート用）にした画面。撮ったら横 16:9 に戻す（書き出しの画面は横で写す）
  const hideStatus = () =>
    page.waitForFunction(() => !document.querySelector('#status').classList.contains('show'), null, {
      timeout: 15_000,
    });
  // 見本は横長の見開きなので、縦の枠が絵に収まるよう、撮るあいだだけ選んでいる地点の拡大率を上げる
  const zoomBefore = await page.locator('#zoomN').inputValue();
  const setZoom = async (v) => {
    await page.locator('#zoomN').fill(v);
    await page.locator('#zoomN').press('Enter');
  };
  await page.locator('#ratio [data-ratio="9:16"]').click();
  await setZoom('500');
  await page.mouse.move(0, 0);
  await hideStatus();
  await sleep(300);
  await page.screenshot({ path: `${OUT}/vertical.png` });
  await setZoom(zoomBefore);
  await page.locator('#ratio [data-ratio="16:9"]').click();
  await page.mouse.move(0, 0);
  await hideStatus();
  await sleep(300);

  // 4. 書き出しの画面
  await page.locator('#openExport').click();
  await page.locator('#exportDialog').waitFor();
  await sleep(200);
  await page.locator('#exportDialog').screenshot({ path: `${OUT}/export.png` });

  await browser.close();
  console.log(`${OUT}/ に写真を保存しました`);
} finally {
  server.kill();
}
