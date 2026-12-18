/** 数値を min〜max に収める */
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** 数値に直せなければ既定値 d を返す */
export const val = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
