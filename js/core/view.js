// 波形の見える範囲（拡大・縮小）の計算（DOM に触れない）
// 範囲は { from: 始まりの秒, span: 長さの秒 }。倍率 zoom のとき、長さは動画の長さ ÷ zoom

/** 選べる倍率 */
export const ZOOMS = [1, 2, 4, 8, 16, 32];

/** 倍率 z を dir（1 = 拡大・-1 = 縮小）へ1段変える。段に無い値は、近い段から進める */
export function zoomStep(z, dir) {
  if (dir > 0) return ZOOMS.find((v) => v > z) ?? ZOOMS.at(-1);
  return ZOOMS.findLast((v) => v < z) ?? ZOOMS[0];
}

/** 動画の長さ d・倍率 zoom・始まり start の見える範囲。0 秒より前・終わりより後ろへは出ない */
export function viewOf(d, zoom, start) {
  if (!(d > 0)) return { from: 0, span: 0 };
  const span = d / Math.max(1, zoom);
  return { from: Math.min(Math.max(0, start), d - span), span };
}

/** 倍率 zoom のとき、時刻 t を範囲の frac（0 = 左の端・1 = 右の端）の所に置く始まり */
export function keepAt(t, frac, d, zoom) {
  const span = d / Math.max(1, zoom);
  return viewOf(d, zoom, t - frac * span).from;
}

/** 再生位置 t が範囲 view の外へ出たら、t が左の端の近く（長さの 5%）に来る始まりを返す。中なら今の始まり */
export function follow(view, t, d) {
  const { from, span } = view;
  if (t >= from && t <= from + span) return from;
  return Math.min(Math.max(0, t - span * 0.05), Math.max(0, d - span));
}
