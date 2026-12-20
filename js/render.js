// Canvas への描画：プレビュー・カメラ経路の地図・波形タイムライン
import { $ } from './dom.js';
import { state, audio } from './state.js';
import { ready, sheet, frame, cameraOf, transitionOf, startTimeOf, total, beats } from './app.js';
import { onEvery } from './core/beats.js';
import { viewOf, follow } from './core/view.js';
import { peakAt } from './core/peaks.js';
import { offset } from './audio.js';

export const map = $('map');
export const preview = $('preview');
export const wave = $('wave');
const mc = map.getContext('2d');
const wc = wave.getContext('2d');

/** Canvas の色。css/style.css のトークンを読む（色は CSS の1か所で決める） */
let colors;
function theme() {
  if (colors) return colors;
  const css = getComputedStyle(document.documentElement),
    v = (name) => css.getPropertyValue(name).trim();
  colors = {
    map: v('--canvas-map'),
    wave: v('--canvas-wave'),
    waveLine: v('--wave'),
    grid: v('--grid'),
    accent: v('--accent'),
    keyframe: v('--keyframe'),
    playhead: v('--playhead'),
    beat: v('--beat'),
    text: v('--text-muted'),
    surface: v('--surface'),
    video: v('--video'),
    font: v('--font'),
  };
  return colors;
}

/** #rrggbb に透明度をつける */
function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** つないだ絵を、左上 (x, y)・1画素あたり k の大きさで描く */
function drawSheet(ctx, x, y, k) {
  const s = sheet();
  state.images.forEach(({ img }, i) => {
    const part = s.parts[i];
    ctx.drawImage(img, x + part.x * k, y, part.w * k, s.height * k);
  });
}

/** canvas c に、カメラ p で映した画像を描く */
export function drawFrame(c, p) {
  const ctx = c.getContext('2d');
  // 動画の背景（画像の外）は黒のまま。書き出す映像の色はテーマに合わせない
  ctx.fillStyle = theme().video;
  ctx.fillRect(0, 0, c.width, c.height);
  if (!ready() || !p) return;
  const a = cameraOf(p),
    s = (a.scale * c.width) / frame().w,
    sh = sheet();
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(a.rad);
  ctx.scale(s, s);
  ctx.imageSmoothingQuality = 'high';
  drawSheet(ctx, -a.x * sh.width, -a.y * sh.height, 1);
  ctx.restore();
}

/** 地図の中で画像が描かれる範囲（表示の拡大・移動を含む。canvas の画素） */
export function mapRect() {
  const { mapView: v } = state,
    sh = sheet();
  const s = Math.min(map.width / sh.width, map.height / sh.height),
    w = sh.width * s,
    h = sh.height * s;
  return { x: ((map.width - w) / 2) * v.z + v.x, y: ((map.height - h) / 2) * v.z + v.y, w: w * v.z, h: h * v.z };
}

/** canvas は縮めて表示されるので、線や丸は表示の大きさに合わせて太らせる（画面 1px あたりの canvas の画素） */
export function mapScale() {
  return map.width / (map.clientWidth || map.width);
}

/** 選んでいる地点の枠の回転つまみ（canvas の画素）。無ければ null */
export function rotateHandle() {
  const p = state.points[state.selected];
  if (!ready() || !p || state.playing) return null;
  const r = mapRect(),
    k = mapScale(),
    a = cameraOf(p),
    cx = r.x + a.x * r.w,
    cy = r.y + a.y * r.h,
    d = ((frame().h / a.scale / sheet().height) * r.h) / 2 + 22 * k;
  return { cx, cy, x: cx - d * Math.sin(a.rad), y: cy - d * Math.cos(a.rad), k };
}

/** 地図：画像・経路・映る範囲（青い枠）・地点の番号を描く */
export function mapDraw(p = state.points[state.selected]) {
  const { points, selected } = state;
  const c = theme();
  mc.fillStyle = c.map;
  mc.fillRect(0, 0, map.width, map.height);
  if (!ready()) {
    // 案内は canvas の上に重ねたボタン（#mapEmpty）が出す
    $('mapInfo').textContent = '画像が未設定です。「漫画の画像を開く」から開いてください';
    return;
  }
  const r = mapRect();
  // canvas は縮めて表示されるので、線や番号は表示の大きさに合わせて太らせる
  const k = mapScale();
  const sh = sheet();
  drawSheet(mc, r.x, r.y, r.w / sh.width);
  // 経路と枠が見えるよう、画像を少しだけ白く寄せる
  mc.fillStyle = alpha(c.surface, 0.25);
  mc.fillRect(r.x, r.y, r.w, r.h);

  // 経路（点線）
  mc.save();
  mc.strokeStyle = c.accent;
  mc.lineWidth = 2 * k;
  mc.setLineDash([6 * k, 5 * k]);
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
      f = frame(),
      vw = (f.w / a.scale / sh.width) * r.w,
      vh = (f.h / a.scale / sh.height) * r.h;
    mc.save();
    mc.translate(x, y);
    mc.rotate(-a.rad);
    mc.fillStyle = alpha(c.accent, 0.12);
    mc.fillRect(-vw / 2, -vh / 2, vw, vh);
    mc.strokeStyle = c.accent;
    mc.lineWidth = 2.5 * k;
    mc.strokeRect(-vw / 2, -vh / 2, vw, vh);
    mc.restore();
  }

  // 回転つまみ（選んでいる地点を表示しているときだけ）
  const handle = p === points[selected] ? rotateHandle() : null;
  if (handle) {
    const a = cameraOf(p),
      top = ((frame().h / a.scale / sh.height) * r.h) / 2;
    mc.save();
    mc.strokeStyle = c.accent;
    mc.lineWidth = 2 * k;
    mc.beginPath();
    mc.moveTo(handle.cx - top * Math.sin(a.rad), handle.cy - top * Math.cos(a.rad));
    mc.lineTo(handle.x, handle.y);
    mc.stroke();
    mc.beginPath();
    mc.arc(handle.x, handle.y, 7 * k, 0, 2 * Math.PI);
    mc.fillStyle = c.surface;
    mc.fill();
    mc.stroke();
    mc.restore();
  }

  // 地点の番号
  points.forEach((q, i) => {
    const a = cameraOf(q),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h;
    const rad = (i === selected ? 14 : 13) * k;
    // 絵の上でも読めるよう、白い縁と影を付ける
    mc.save();
    mc.shadowColor = 'rgba(0,0,0,0.35)';
    mc.shadowBlur = 6 * k;
    mc.shadowOffsetY = 1 * k;
    mc.beginPath();
    mc.arc(x, y, rad + 3 * k, 0, 2 * Math.PI);
    mc.fillStyle = c.surface;
    mc.fill();
    mc.restore();
    mc.beginPath();
    mc.arc(x, y, rad, 0, 2 * Math.PI);
    mc.fillStyle = i === selected ? c.keyframe : c.surface;
    mc.fill();
    mc.lineWidth = 2.5 * k;
    mc.strokeStyle = c.keyframe;
    mc.stroke();
    mc.fillStyle = i === selected ? c.surface : c.keyframe;
    mc.font = `bold ${14 * k}px ${c.font}`;
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    mc.fillText(i + 1, x, y);
  });
  const n = state.images.length,
    first = state.images[0].img;
  $('mapInfo').textContent =
    n === 1
      ? `元画像 ${first.naturalWidth} × ${first.naturalHeight} px ｜ ${points.length} 地点`
      : `画像 ${n} 枚（全体 ${Math.round(sh.width)} × ${Math.round(sh.height)} px）｜ ${points.length} 地点`;
}

/** 波形の描く座標の高さ。画面の高さが変わっても、この高さで描いて拡大・縮小する */
const WAVE_H = 120;

/**
 * 波形の canvas の画素を、画面に出ている大きさ（×画面の倍率）に合わせる。
 * 縦横を同じ倍率にするので、文字や線が横に伸びない。描く座標の幅を返す（高さは WAVE_H）
 */
function fitWave() {
  const cw = wave.clientWidth,
    ch = wave.clientHeight;
  if (!cw || !ch) return wave.width / (wave.height / WAVE_H); // 隠れているときは今の大きさのまま
  const dpr = window.devicePixelRatio || 1,
    pw = Math.round(cw * dpr),
    ph = Math.round(ch * dpr);
  if (wave.width !== pw || wave.height !== ph) {
    wave.width = pw;
    wave.height = ph;
  }
  const k = ph / WAVE_H;
  wc.setTransform(k, 0, 0, k, 0, 0);
  return pw / k;
}

/** 波形タイムライン：波形・拍線・目盛り・地点の開始時刻・再生位置を描く */
export function waveDraw() {
  const { points, current, selected } = state;
  const w = fitWave(),
    h = WAVE_H,
    d = total();
  const c = theme();
  wc.fillStyle = c.wave;
  wc.fillRect(0, 0, w, h);
  if (d <= 0) {
    wc.fillStyle = c.text;
    wc.font = `16px ${c.font}`;
    wc.textAlign = 'center';
    wc.fillText('BGMまたはカメラ地点を追加してください', w / 2, h / 2);
    waveRangeText(0, 0);
    return;
  }

  // 見える範囲（拡大しているときは一部）。再生中は再生位置を範囲の中に保つ
  if (state.playing) state.waveStart = follow(viewOf(d, state.waveZoom, state.waveStart), current, d);
  const { from, span } = viewOf(d, state.waveZoom, state.waveStart),
    xOf = (t) => ((t - from) / span) * w;
  state.waveStart = from;
  waveRangeText(from, span);

  // 波形
  const mid = 59;
  wc.strokeStyle = c.waveLine;
  wc.lineWidth = 1;
  wc.beginPath();
  if (audio.buffer && audio.peaks)
    for (let x = 0; x < w; x++) {
      const t = offset() + from + (x / w) * span;
      if (t > audio.buffer.duration) break;
      // 1ピクセルにかかる時間の、いちばん大きい振幅（拡大しても立ち上がりが本当の位置に出る）
      const v = peakAt(audio.peaks, audio.buffer.duration, t, t + span / w) * 43;
      wc.moveTo(x, mid - v);
      wc.lineTo(x, mid + v);
    }
  wc.stroke();

  // 拍線（青）。1拍目から数えて4拍ごとに濃く。混み合うときは間引く
  const list = beats(d).filter((b) => b.t >= from && b.t <= from + span),
    stride = Math.max(1, Math.ceil((4 * list.length) / w));
  for (const b of list) {
    if (!onEvery(b.n, stride)) continue;
    const accent = onEvery(b.n, 4);
    wc.fillStyle = alpha(c.beat, accent ? 0.55 : 0.22);
    wc.fillRect(xOf(b.t), 15, accent ? 2 : 1, 88);
  }

  // 秒の目盛り
  const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((x) => span / x <= 12) || 600,
    digits = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  wc.font = `12px ${c.font}`;
  wc.textAlign = 'left';
  for (let t = Math.ceil(from / step - 1e-9) * step; t <= from + span + 1e-9; t += step) {
    const x = xOf(t);
    wc.fillStyle = c.grid;
    wc.fillRect(x, 14, 1, 88);
    wc.fillStyle = c.text;
    wc.fillText(t.toFixed(digits) + 's', x + 3, 116);
  }

  // 地点の開始時刻（琥珀色。地図の番号と同じ色）
  wc.font = `bold 12px ${c.font}`;
  points.forEach((p, i) => {
    const t = startTimeOf(i);
    if (t > d || t < from || t > from + span) return;
    const x = xOf(t);
    wc.fillStyle = c.keyframe;
    wc.fillRect(x, 0, i === selected ? 3 : 2, 100);
    wc.fillText(String(i + 1), x + 5, 12);
  });

  // 再生位置
  wc.fillStyle = c.playhead;
  if (current >= from && current <= from + span) wc.fillRect(Math.min(w - 2, xOf(current)), 0, 2, h);
}

/** 波形の下に倍率と見えている範囲を出す */
function waveRangeText(from, span) {
  const el = $('waveRange');
  if (el) el.textContent = `×${state.waveZoom} ｜ ${from.toFixed(2)}〜${(from + span).toFixed(2)} 秒`;
}
