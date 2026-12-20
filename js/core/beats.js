// 拍の並び：拍の線・クリック音・クオンタイズの格子の元（DOM に触れない）
// 拍の刻み方は2つ。
// - BPM で刻む：{ mode: 'bpm', bpm, origin }（origin = 1拍目の位置。動画の秒）
// - 検出した拍：{ mode: 'detected', times, first, offset, bpm, origin }
//   （times = 検出した拍の音源の秒、first = 1拍目にする拍の番号、offset = 音源の開始位置。
//    拍が2つ未満なら bpm・origin で刻む）

const EPS = 1e-9;
/** 延ばすときの間隔の下限（秒）。同じ時刻の拍が並んでいても止まるように */
const MIN_STEP = 0.05;

/** 一定の間隔 step で、時刻 at（番号 n）から前（dir = -1）か後ろ（dir = 1）へ延ばし、0〜end 秒に入る拍を足す */
function extend(out, at, n, step, end, dir) {
  const s = Math.max(step, MIN_STEP);
  // 範囲の外から始まっても、範囲に入るまで進める（前へは 0 秒、後ろへは end 秒を過ぎたら終わり）
  for (let k = 1; ; k++) {
    const t = at + dir * k * s;
    if (dir < 0 ? t < -EPS : t > end + EPS) break;
    if (t >= -EPS && t <= end + EPS) out.push({ t: Math.max(0, t), n: n + dir * k });
  }
}

/**
 * 動画の 0〜end 秒にある拍を、時刻の順に返す。
 * 各拍は { t: 動画の秒, n: 1拍目から数えた番号（1拍目が 0。前はマイナス）}
 */
export function beatList(spec, end) {
  const out = [];
  if (spec.mode === 'detected' && spec.times?.length >= 2) {
    const { times } = spec,
      first = Math.min(Math.max(0, spec.first | 0), times.length - 1),
      off = spec.offset || 0;
    times.forEach((a, i) => {
      const t = a - off;
      if (t >= -EPS && t <= end + EPS) out.push({ t: Math.max(0, t), n: i - first });
    });
    // 最初の拍より前・最後の拍より後ろは、端の拍の間隔で延ばす
    const last = times.length - 1;
    extend(out, times[0] - off, -first, times[1] - times[0], end, -1);
    extend(out, times[last] - off, last - first, times[last] - times[last - 1], end, 1);
    return out.sort((a, b) => a.t - b.t);
  }
  const step = 60 / spec.bpm,
    origin = spec.origin || 0;
  // || 0：Math.ceil が -0 を返すときも 0 にする
  for (let k = Math.ceil(-origin / step - EPS) || 0; ; k++) {
    const t = origin + k * step;
    if (t > end + EPS) break;
    out.push({ t: Math.max(0, t), n: k });
  }
  return out;
}

/** 番号 n の拍が、1拍目から数えて every 拍ごとの拍か（マイナスの番号も数える） */
export const onEvery = (n, every) => ((n % every) + every) % every === 0;

/**
 * クオンタイズの格子（動画の秒・小さい順）。
 * grid は拍の数：0.5（8分音符）は拍と拍のまん中も入れ、2 以上は1拍目から数えて grid 拍ごと
 */
export function gridTimes(beats, grid) {
  if (grid < 1) {
    const out = [];
    beats.forEach((b, i) => {
      out.push(b.t);
      if (i < beats.length - 1) out.push((b.t + beats[i + 1].t) / 2);
    });
    return out;
  }
  return beats.filter((b) => onEvery(b.n, grid)).map((b) => b.t);
}

/** 時刻の一覧 times のうち、t にいちばん近いものの番号（空なら 0） */
export function nearestIndex(times, t) {
  let best = 0;
  times.forEach((v, i) => {
    if (Math.abs(v - t) < Math.abs(times[best] - t)) best = i;
  });
  return best;
}

/**
 * 検出し直したときの1拍目を、それまでの1拍目 keep（音源の秒）に合わせて決める。
 * keep が検出した拍の近く（1/4 拍以内）なら、拍はそのままで、いちばん近い拍を1拍目にする。
 * 拍と拍のあいだなら、拍の間隔はそのままで keep に拍が来るよう全体をずらす（0 秒より前になった拍は落とす）。
 * ずらす量は、keep のいちばん近くの拍の間隔で数えた、いちばん近い格子の点からのずれ（何拍分も動かさない）
 */
export function alignFirst(times, keep) {
  if (!times.length) return { times, first: 0 };
  const i = nearestIndex(times, keep),
    step = times.length > 1 ? (i + 1 < times.length ? times[i + 1] - times[i] : times[i] - times[i - 1]) : 0;
  if (!(step > 0)) return { times, first: i };
  let d = (keep - times[i]) % step;
  if (d > step / 2) d -= step;
  if (d < -step / 2) d += step;
  if (Math.abs(d) <= step / 4) return { times, first: i };
  const moved = times.map((t) => t + d).filter((t) => t >= 0);
  return { times: moved, first: nearestIndex(moved, keep) };
}

/**
 * 検出した拍 len 個のうち、1拍目にする拍の番号 first を dir（-1 = 前・1 = 後ろ）へ1つずらす。
 * 範囲の外になるときは、逆へ3つずらす（4拍ごとの小節の頭は同じ所になる）
 */
export function shiftFirst(first, len, dir) {
  let n = first + dir;
  if (n < 0) n += 4;
  if (n > len - 1) n -= 4;
  // 拍が4つ未満で、逆へずらしても収まらないときは、反対の端へ回す
  if (n < 0 || n > len - 1) n = len > 0 ? (((first + dir) % len) + len) % len : 0;
  return n;
}

/** BPM で刻むときの1拍目の位置 origin（秒）を、1拍の長さ step だけ dir へずらす。0 秒より前になるときは3拍後ろへ */
export function shiftOrigin(origin, step, dir) {
  const o = origin + dir * step;
  return +(o < -EPS ? o + 4 * step : Math.max(0, o)).toFixed(3);
}
