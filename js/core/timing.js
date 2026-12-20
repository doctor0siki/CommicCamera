// 地点のタイミングの編集（DOM に触れない）
// どの編集も「動かした地点のタイミングだけが変わり、他の地点の開始時刻は動かない」ようにする。
// 地点は停止時間 hold と移動時間 travel を持ち、travel は「次の地点の開始 − 自分の開始 − hold」で決まる。

const EPS = 1e-6;

/** 各地点の開始時刻（秒） */
export function starts(points, firstStart) {
  const out = [];
  let t = firstStart;
  for (const p of points) {
    out.push(t);
    t += p.hold + p.travel;
  }
  return out;
}

/** 開始時刻の一覧 s に合わせて移動時間を決め直し、1番の開始時刻を返す（最後の地点の移動時間は変えない） */
function applyStarts(points, s) {
  points.forEach((p, i) => {
    if (i < points.length - 1) p.travel = Math.max(0, s[i + 1] - s[i] - p.hold);
  });
  return s[0] ?? 0;
}

/**
 * 地点 i の開始時刻を t にする。前の地点の停止時間に食い込む・次の地点を追い越すときは何もしない。
 * @returns {{ok: boolean, firstStart: number, min: number, max: number}}
 */
export function moveStart(points, firstStart, i, t) {
  const s = starts(points, firstStart);
  const min = i > 0 ? s[i - 1] + points[i - 1].hold : 0;
  const max = i < points.length - 1 ? s[i + 1] - points[i].hold : Infinity;
  if (!Number.isFinite(t) || t < min - EPS || t > max + EPS) return { ok: false, firstStart, min, max };
  s[i] = Math.min(Math.max(t, min), max);
  return { ok: true, firstStart: applyStarts(points, s), min, max };
}

/** 地点 i の停止時間を hold にする。次の地点の開始時刻は動かさず、移動時間が吸収する */
export function setHold(points, i, hold) {
  const p = points[i];
  if (i === points.length - 1) {
    p.hold = hold;
    return { ok: true, max: Infinity };
  }
  const gap = p.hold + p.travel;
  if (hold > gap + EPS) return { ok: false, max: gap };
  p.hold = Math.min(hold, gap);
  p.travel = gap - p.hold;
  return { ok: true, max: gap };
}

/** 地点 i の移動時間を travel にする。次の地点の開始時刻は動かさず、停止時間が吸収する */
export function setTravel(points, i, travel) {
  const p = points[i];
  if (i === points.length - 1) {
    p.travel = travel;
    return { ok: true, max: Infinity };
  }
  const gap = p.hold + p.travel;
  if (travel > gap + EPS) return { ok: false, max: gap };
  p.travel = Math.min(travel, gap);
  p.hold = gap - p.travel;
  return { ok: true, max: gap };
}

/**
 * 地点 i を複製して、すぐ後ろに入れる。
 * 次の地点があれば、移動区間の真ん中に入れる（停止時間が収まらなければ縮める）。最後なら移動時間のあとに足す
 */
export function duplicateAfter(points, i) {
  const p = points[i];
  const copy = { ...p };
  if (i < points.length - 1) {
    const s = starts(points, 0);
    const at = s[i] + p.hold + p.travel / 2;
    copy.hold = Math.min(p.hold, s[i + 1] - at);
    copy.travel = s[i + 1] - at - copy.hold;
    p.travel = at - s[i] - p.hold;
  }
  points.splice(i + 1, 0, copy);
}

/** 時刻（停止・移動）はそのままで、カメラの中身（位置・拡大率・回転・緩急・カーブ）を入れ替える */
export function swapShots(points, i, j) {
  const a = points[i],
    b = points[j];
  points[i] = { ...b, hold: a.hold, travel: a.travel };
  points[j] = { ...a, hold: b.hold, travel: b.travel };
}

/**
 * 一覧のドラッグでの並べ替え：from 番目のカメラの中身を to 番目へ移し、あいだを詰める。
 * 時刻（停止・移動）は位置に残るので、どの地点の開始時刻も変わらない
 */
export function moveShot(points, from, to) {
  if (from === to) return;
  const times = points.map((p) => ({ hold: p.hold, travel: p.travel })),
    shots = points.slice(),
    [moved] = shots.splice(from, 1);
  shots.splice(to, 0, moved);
  shots.forEach((p, i) => (points[i] = { ...p, ...times[i] }));
}

/**
 * 格子。数なら 0 秒からその秒ごと、配列なら時刻の一覧（小さい順。検出した拍や1拍目の位置から作ったもの）。
 * 格子の点に番号 k（0, 1, 2 …）を振り、time(k)・near(t)・up(x) で行き来する。一覧の後ろは最後の間隔で延ばす
 */
function gridOf(g) {
  if (!Array.isArray(g))
    return {
      time: (k) => k * g,
      near: (t) => Math.max(0, Math.round(t / g)),
      up: (x) => Math.ceil(x / g - EPS),
    };
  const last = g.length - 1,
    step = last > 0 ? g[last] - g[last - 1] : 0.5,
    time = (k) => (k <= last ? g[Math.max(0, k)] : g[last] + (k - last) * step);
  return {
    time,
    near: (t) => {
      if (t >= g[last]) return last + Math.max(0, Math.round((t - g[last]) / step));
      let lo = 0,
        hi = last;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (g[mid] <= t) lo = mid;
        else hi = mid;
      }
      return t - g[lo] <= g[hi] - t ? lo : hi;
    },
    up: (x) => {
      if (x > g[last] + EPS) return last + Math.ceil((x - g[last]) / step - EPS);
      const k = g.findIndex((v) => v >= x - EPS);
      return k < 0 ? 0 : k;
    },
  };
}
const hasGrid = (g) => (Array.isArray(g) ? g.length > 0 : g > 0);

/**
 * 全地点の開始時刻を、格子 beat（秒の間隔か、時刻の一覧）のいちばん近い所にそろえる。
 * 前の地点と同じ拍、または前の地点の停止時間に食い込むときは、順番を保って入る拍まで後ろへ送る。
 * 停止時間は変えない。新しい1番の開始時刻を返す
 */
export function quantize(points, firstStart, beat) {
  if (!points.length) return firstStart;
  const g = gridOf(beat),
    s = starts(points, firstStart);
  const ks = []; // 格子の番号（整数）
  points.forEach((p, i) => {
    let k = g.near(s[i]);
    if (i > 0) k = Math.max(k, ks[i - 1] + 1, g.up(g.time(ks[i - 1]) + points[i - 1].hold));
    ks.push(k);
  });
  return applyStarts(points, ks.map(g.time));
}

/**
 * 再生位置 t に地点 p を入れる。他の地点の開始時刻は動かさない。
 * - t に地点が既にあれば、その地点の後ろへ：最後なら停止＋移動のあと、途中なら次の地点との移動区間の真ん中
 * - grid（秒の間隔か、時刻の一覧）を渡すと、いちばん近い格子に吸い付ける
 * - 前の地点の停止中に入るときは前の停止時間を縮め、次の地点までに収まらないときは p の停止時間を縮める
 * @returns {{ok: boolean, index: number, firstStart: number}}
 */
export function insertAt(points, firstStart, t, p, grid = 0) {
  const g = hasGrid(grid) ? gridOf(grid) : null,
    snap = (x) => (g ? g.time(g.near(x)) : Math.max(0, x));
  if (!points.length) {
    points.push(p);
    return { ok: true, index: 0, firstStart: snap(t) };
  }
  const s = starts(points, firstStart),
    n = points.length,
    at = (x) => s.findIndex((v) => Math.abs(v - x) < EPS);
  let target = snap(t),
    i = at(t) >= 0 ? at(t) : at(target);
  if (i >= 0) {
    const q = points[i];
    if (i === n - 1) {
      target = s[i] + q.hold + q.travel;
      if (g) target = g.time(Math.max(g.near(target), g.up(s[i] + q.hold)));
      if (target <= s[i] + EPS)
        target = !g ? s[i] + 0.5 : Array.isArray(grid) ? g.time(g.up(s[i] + 1e-6)) : s[i] + grid;
    } else {
      target = snap(s[i] + q.hold + q.travel / 2);
      if (target <= s[i] + EPS || target >= s[i + 1] - EPS) return { ok: false, index: -1, firstStart };
    }
  }
  // target の直前の地点（無ければ -1）
  const k = s.findLastIndex((v) => v < target - EPS);
  if (k < 0) {
    const gap = s[0] - target;
    p.hold = Math.min(p.hold, gap);
    p.travel = gap - p.hold;
    points.unshift(p);
    return { ok: true, index: 0, firstStart: target };
  }
  const prev = points[k],
    d = target - s[k];
  if (d >= prev.hold) prev.travel = d - prev.hold;
  else {
    prev.hold = d;
    prev.travel = 0;
  }
  if (k < n - 1) {
    const gap = s[k + 1] - target;
    p.hold = Math.min(p.hold, gap);
    p.travel = gap - p.hold;
  }
  points.splice(k + 1, 0, p);
  return { ok: true, index: k + 1, firstStart };
}
