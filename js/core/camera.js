// カメラワークの計算（DOM に触れない純粋な関数）
import { clamp } from './util.js';

/** 出力（プレビュー・書き出し）の基準の大きさ（横 16:9） */
export const W = 1280;
export const H = 720;
export const A = W / H;

/** 動画の向きごとの基準の大きさ。横 16:9 と、ショート用の縦 9:16 */
export const RATIOS = {
  '16:9': { w: W, h: H },
  '9:16': { w: H, h: W },
};

/** 向き（'16:9'・'9:16'）の基準の大きさ。知らない向きは横 16:9 */
export const frameOf = (ratio) => ({ ...(RATIOS[ratio] || RATIOS['16:9']) });

/** 書き出す動画の大きさ。res は解像度の選択肢の値（横 16:9 のときの幅）。縦 9:16 では同じ倍率で縦長にする */
export function outputSize(ratio, res) {
  const f = frameOf(ratio),
    k = res / W;
  return { w: f.w * k, h: f.h * k };
}

/** 拡大率の上限（%）。下限は 100%（1枚目の画像全体） */
export const MAX_ZOOM = 3000;
/** 回転の上限（°）。-MAX_ROTATE〜MAX_ROTATE。0° と 360° の地点のあいだでは1回転する */
export const MAX_ROTATE = 360;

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
 * x, y: 画像内の位置（0〜1）／z: 拡大率（100〜MAX_ZOOM%）／r: 回転（-MAX_ROTATE〜MAX_ROTATE°）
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
 * 拡大率 100% は bw × bh（既定は画像全体。画像をつないだときは1枚目）がちょうど映る大きさ。
 * frame は出力の基準の大きさ（動画の向き。既定は横 16:9）
 */
export function camera(p, iw, ih, bw = iw, bh = ih, frame = RATIOS['16:9']) {
  const scale = (Math.min(frame.w / bw, frame.h / bh) * p.z) / 100;
  const rad = (p.r * Math.PI) / 180;
  // 中心は置いた位置のまま（画像の中 0〜1 にだけ収める）。枠は画像の外へはみ出してよく、はみ出した所は黒く映る
  return { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), scale, rad };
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
