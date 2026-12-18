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
 * 全地点の開始時刻を、曲の頭（0秒）から beat 秒ごとの格子のいちばん近い拍にそろえる。
 * 前の地点と同じ拍、または前の地点の停止時間に食い込むときは、順番を保って入る拍まで後ろへ送る。
 * 停止時間は変えない。新しい1番の開始時刻を返す
 */
export function quantize(points, firstStart, beat) {
  if (!points.length) return firstStart;
  const s = starts(points, firstStart);
  const ks = []; // 拍の番号（整数）
  points.forEach((p, i) => {
    let k = Math.max(0, Math.round(s[i] / beat));
    if (i > 0) {
      const earliest = Math.ceil((ks[i - 1] * beat + points[i - 1].hold) / beat - EPS);
      k = Math.max(k, ks[i - 1] + 1, earliest);
    }
    ks.push(k);
  });
  return applyStarts(
    points,
    ks.map((k) => k * beat),
  );
}

/**
 * 追加した地点（最後の地点）だけを、曲の頭から grid 秒ごとの格子のいちばん近い所に吸い付ける。
 * 2つ目以降は前の地点の移動時間で合わせ、前の地点の停止中には入れない。新しい1番の開始時刻を返す
 */
export function snapNew(points, firstStart, grid) {
  const n = points.length;
  if (!n) return firstStart;
  if (n === 1) return Math.max(0, Math.round(firstStart / grid)) * grid;
  const s = starts(points, firstStart),
    prev = points[n - 2],
    target = s[n - 2] + prev.hold + prev.travel;
  const k = Math.max(Math.round(target / grid), Math.ceil((s[n - 2] + prev.hold) / grid - EPS));
  prev.travel = Math.max(0, k * grid - s[n - 2] - prev.hold);
  return firstStart;
}
