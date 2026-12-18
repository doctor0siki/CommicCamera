// カメラワークの計算（DOM に触れない純粋な関数）
import { clamp } from './util.js';

/** 出力（プレビュー・書き出し）の基準の大きさ */
export const W = 1280;
export const H = 720;
export const A = W / H;

/** 緩急の種類と表示名 */
export const easeNames = {
  smooth: 'スムーズ',
  linear: '一定',
  in: '加速',
  out: '減速',
  cut: '瞬間',
  snap: '急加速・急停止',
};

/**
 * 地点（キーフレーム）を作る
 * x, y: 画像内の位置（0〜1）／z: 拡大率（100〜1000%）／r: 回転（-30〜30°）
 * hold: 停止時間（秒）／travel: 次の地点までの移動時間（秒）
 */
export const point = (x = 0.5, y = 0.5, z = 100) => ({
  x,
  y,
  z,
  r: 0,
  hold: 0.6,
  travel: 0.5,
  ease: 'smooth',
  zoomEase: 'same',
  rotationEase: 'same',
  curve: 0,
});

/** 0〜1 の進み具合 t に緩急 e をかける */
export function easing(t, e) {
  switch (e) {
    case 'linear':
      return t;
    case 'in':
      return t * t;
    case 'out':
      return 1 - (1 - t) ** 2;
    case 'cut':
      return t >= 1 ? 1 : 0;
    case 'snap':
      return t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4;
    default:
      return t * t * (3 - 2 * t);
  }
}

/** 地点 p から q へ、進み具合 t のときのカメラ（aspect は画像の縦横比） */
export function transition(p, q, t, aspect = A) {
  t = clamp(t, 0, 1);
  const u = easing(t, p.ease),
    uz = easing(t, p.zoomEase && p.zoomEase !== 'same' ? p.zoomEase : p.ease),
    ur = easing(t, p.rotationEase && p.rotationEase !== 'same' ? p.rotationEase : p.ease),
    dx = q.x - p.x,
    dy = q.y - p.y,
    b = (p.curve || 0) / 100,
    arc = 2 * u * (1 - u) * b;
  return {
    x: p.x + dx * u - (dy / aspect) * arc,
    y: p.y + dy * u + dx * aspect * arc,
    z: p.z * Math.pow(q.z / p.z, uz),
    r: p.r + (q.r - p.r) * ur,
  };
}

/**
 * 画像（iw × ih）を地点 p で映すときの中心・倍率・回転。
 * 画像の外が映らないよう、中心を画像の内側に収める
 */
export function camera(p, iw, ih) {
  const scale = (Math.min(W / iw, H / ih) * p.z) / 100;
  const rad = (p.r * Math.PI) / 180;
  const ex = (Math.abs(Math.cos(rad)) * W + Math.abs(Math.sin(rad)) * H) / 2 / scale / iw,
    ey = (Math.abs(Math.sin(rad)) * W + Math.abs(Math.cos(rad)) * H) / 2 / scale / ih;
  return { x: ex >= 0.5 ? 0.5 : clamp(p.x, ex, 1 - ex), y: ey >= 0.5 ? 0.5 : clamp(p.y, ey, 1 - ey), scale, rad };
}

/** 地点 i の開始時刻（秒） */
export function startTime(points, firstStart, i) {
  return firstStart + points.slice(0, i).reduce((n, p) => n + p.hold + p.travel, 0);
}

/** カメラ経路の長さ（秒）。最後の地点の移動時間は数えない */
export function cameraTotal(points, firstStart) {
  return (
    (points.length ? firstStart : 0) +
    points.reduce((n, p, i) => n + p.hold + (i < points.length - 1 ? p.travel : 0), 0)
  );
}

/** 時刻 t（秒）のカメラ */
export function cameraAt(points, firstStart, t, aspect = A) {
  if (!points.length) return point();
  t = Math.max(0, t - firstStart);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (t < p.hold || i === points.length - 1) return p;
    t -= p.hold;
    if (p.travel > 0 && t < p.travel) return transition(p, points[i + 1], t / p.travel, aspect);
    t -= p.travel;
  }
  return points.at(-1);
}

/** 停止と移動の比率を保ったまま、停止＋移動を interval 秒にする */
export function fitBeat(p, interval) {
  const sum = p.hold + p.travel;
  const ratio = sum > 0 ? p.hold / sum : 0;
  p.hold = interval * ratio;
  p.travel = interval - p.hold;
}
