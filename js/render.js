// Canvas への描画：プレビュー・カメラ経路の地図・波形タイムライン
import { $ } from './dom.js';
import { state, audio } from './state.js';
import { W, H } from './core/camera.js';
import { ready, cameraOf, transitionOf, startTimeOf, total, bpmValue } from './app.js';
import { offset } from './audio.js';

export const map = $('map');
export const preview = $('preview');
export const wave = $('wave');
const mc = map.getContext('2d');
const wc = wave.getContext('2d');

/** canvas c に、カメラ p で映した画像を描く */
export function drawFrame(c, p) {
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  if (!ready() || !p) return;
  const { img } = state;
  const a = cameraOf(p),
    s = (a.scale * c.width) / W;
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(a.rad);
  ctx.scale(s, s);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -a.x * img.naturalWidth, -a.y * img.naturalHeight);
  ctx.restore();
}

/** 地図の中で画像が描かれる範囲 */
export function mapRect() {
  const { img } = state;
  const s = Math.min(map.width / img.naturalWidth, map.height / img.naturalHeight),
    w = img.naturalWidth * s,
    h = img.naturalHeight * s;
  return { x: (map.width - w) / 2, y: (map.height - h) / 2, w, h };
}

/** 地図：画像・経路・映る範囲（黄色い枠）・地点の番号を描く */
export function mapDraw(p = state.points[state.selected]) {
  const { img, points, selected } = state;
  mc.fillStyle = '#08090c';
  mc.fillRect(0, 0, map.width, map.height);
  if (!ready()) {
    mc.fillStyle = '#a4a9b7';
    mc.font = '28px sans-serif';
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    mc.fillText('「画像を差し替え」から漫画の画像を開いてください', map.width / 2, map.height / 2);
    $('mapInfo').textContent = '画像が未設定です。「画像を差し替え」から開いてください';
    return;
  }
  const r = mapRect();
  mc.drawImage(img, r.x, r.y, r.w, r.h);
  mc.fillStyle = '#0003';
  mc.fillRect(r.x, r.y, r.w, r.h);

  // 経路（点線）
  mc.save();
  mc.strokeStyle = '#f5cd52';
  mc.lineWidth = 3;
  mc.setLineDash([9, 7]);
  mc.beginPath();
  points.forEach((q, i) => {
    const a = cameraOf(q),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h;
    if (!i) {
      mc.moveTo(x, y);
      return;
    }
    const prev = points[i - 1];
    if (prev.travel === 0 || prev.ease === 'cut') {
      mc.lineTo(x, y);
      return;
    }
    for (let k = 1; k <= 40; k++) {
      const c = cameraOf(transitionOf(prev, q, k / 40));
      mc.lineTo(r.x + c.x * r.w, r.y + c.y * r.h);
    }
  });
  mc.stroke();
  mc.restore();

  // 実際に映る範囲
  if (p) {
    const a = cameraOf(p),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h,
      vw = (W / a.scale / img.naturalWidth) * r.w,
      vh = (H / a.scale / img.naturalHeight) * r.h;
    mc.save();
    mc.translate(x, y);
    mc.rotate(-a.rad);
    mc.fillStyle = '#f5cd5220';
    mc.fillRect(-vw / 2, -vh / 2, vw, vh);
    mc.strokeStyle = '#f5cd52';
    mc.lineWidth = 4;
    mc.strokeRect(-vw / 2, -vh / 2, vw, vh);
    mc.restore();
  }

  // 地点の番号
  points.forEach((q, i) => {
    const a = cameraOf(q),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h;
    mc.beginPath();
    mc.arc(x, y, 15, 0, 2 * Math.PI);
    mc.fillStyle = i === selected ? '#f5cd52' : '#222630';
    mc.fill();
    mc.lineWidth = 2;
    mc.strokeStyle = '#f5cd52';
    mc.stroke();
    mc.fillStyle = i === selected ? '#111' : '#fff';
    mc.font = 'bold 17px sans-serif';
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    mc.fillText(i + 1, x, y);
  });
  $('mapInfo').textContent = `元画像 ${img.naturalWidth} × ${img.naturalHeight} px ｜ ${points.length} 地点`;
}

/** 波形タイムライン：波形・拍線・目盛り・地点の開始時刻・再生位置を描く */
export function waveDraw() {
  const { points, firstStart, current, exporting, selected } = state;
  const w = wave.width,
    h = wave.height,
    d = total();
  wc.fillStyle = '#0d1016';
  wc.fillRect(0, 0, w, h);
  if (d <= 0) {
    $('stamp').disabled = true;
    wc.fillStyle = '#a4a9b7';
    wc.font = '16px sans-serif';
    wc.textAlign = 'center';
    wc.fillText('BGMまたはカメラ地点を追加してください', w / 2, h / 2);
    return;
  }

  // 波形
  const mid = 59;
  wc.strokeStyle = '#637a9a';
  wc.lineWidth = 1;
  wc.beginPath();
  if (audio.buffer && audio.peaks)
    for (let x = 0; x < w; x++) {
      const t = offset() + (x / w) * d;
      if (t > audio.buffer.duration) break;
      const k = Math.min(audio.peaks.length - 1, Math.floor((t / audio.buffer.duration) * audio.peaks.length)),
        v = audio.peaks[k] * 43;
      wc.moveTo(x, mid - v);
      wc.lineTo(x, mid + v);
    }
  wc.stroke();

  // 拍線（青）。混み合うときは間引く
  const beat = 60 / bpmValue(),
    stride = Math.max(1, Math.ceil((4 * d) / w / beat));
  for (let j = Math.ceil(-firstStart / beat / stride) * stride; firstStart + j * beat <= d; j += stride) {
    const t = firstStart + j * beat;
    if (t < 0) continue;
    const x = (t / d) * w;
    wc.fillStyle = j % 4 === 0 ? '#4b759a99' : '#4b759a40';
    wc.fillRect(x, 15, j % 4 === 0 ? 2 : 1, 88);
  }

  // 秒の目盛り
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((x) => d / x <= 12) || 600;
  wc.font = '12px sans-serif';
  wc.textAlign = 'left';
  for (let t = 0; t <= d; t += step) {
    const x = (t / d) * w;
    wc.fillStyle = '#ffffff22';
    wc.fillRect(x, 14, 1, 88);
    wc.fillStyle = '#a4a9b7';
    wc.fillText(t.toFixed(step < 1 ? 1 : 0) + 's', x + 3, 116);
  }

  // 地点の開始時刻（黄）
  points.forEach((p, i) => {
    const t = startTimeOf(i);
    if (t > d) return;
    const x = (t / d) * w;
    wc.fillStyle = '#f5cd52';
    wc.fillRect(x, 0, 2, 100);
    wc.fillText(String(i + 1), x + 4, 12);
  });

  // 再生位置（赤）
  wc.fillStyle = '#ff6868';
  wc.fillRect(Math.min(w - 2, (current / d) * w), 0, 2, h);
  $('stamp').disabled = exporting || selected < 0;
}
