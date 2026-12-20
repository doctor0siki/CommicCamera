// 音から拍の時刻を1つずつ見つける（DOM に触れない）
// 1. 音の立ち上がりの強さ（周波数ごとの音の増え方の合計）を、1秒に約170回取る
// 2. 立ち上がりの自己相関から、だいたいの拍の間隔（テンポ）を決める
// 3. 動的計画法で「立ち上がりによく乗り、間隔がテンポから大きく外れない」拍の並びを選ぶ
//    （D. Ellis "Beat Tracking by Dynamic Programming" 2007 の方法。テンポが揺れても拍についていく）
// 4. 頭と終わりの、音の無いところに置かれた拍を落とす
// 5. 曲全体に「一定の BPM の格子」を当てはめ、3 の拍と同じくらい音に乗っていれば格子のほうを使う
//    （テンポが一定の曲は、音の薄い区間でも拍がずれていかない。テンポが変わる曲は 3 の拍のまま）
// 6. 拍を音の立ち上がりの位置へ細かく合わせる

const RATE = 11025; // 調べる前に、だいたいこの速さまで間引く
const WIN = 256; // 周波数を調べる窓（約23ms）
const HOP = 64; // 窓をずらす幅（約5.8ms）
const TIGHTNESS = 100; // 拍の間隔がテンポから外れることへの罰の強さ
const MIN_SECONDS = 3;
const MIN_BPM = 60; // テンポを探す範囲（BPM の指定が無いとき）
const MAX_BPM = 240;
const GRID_SHARE = 0.85; // 格子が 3 の拍のこの割合以上に音に乗っていれば、格子を使う
const FIRST_SOUND_RANK = 0.9; // 曲の最初の音：大きい所（上から1割）の音の大きさの
const FIRST_SOUND_LEVEL = 0.1; //   この割合を初めて超えた所
const GRID_RANGE = 0.01; // 格子の間隔を、拍に当てはめた間隔からこの割合まで広く探す
const FAST_SHARE = 0.78; // 速いほうの速さで、拍と拍の間の音が拍の音のこの割合以上あれば、速いほうを拍とする

/** 長さ n（2のべき）の FFT の下ごしらえ */
function fftPlan(n) {
  const bits = Math.log2(n),
    rev = new Uint32Array(n),
    cos = new Float64Array(n / 2),
    sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((-2 * Math.PI * i) / n);
    sin[i] = Math.sin((-2 * Math.PI * i) / n);
  }
  return { n, rev, cos, sin };
}

/** re・im をその場で FFT する */
function fft({ n, rev, cos, sin }, re, im) {
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2,
      step = n / size;
    for (let i = 0; i < n; i += size)
      for (let k = 0; k < half; k++) {
        const c = cos[k * step],
          s = sin[k * step],
          a = i + k,
          b = a + half,
          tr = re[b] * c - im[b] * s,
          ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
  }
}

/** 周波数の帯の区切り（FFT の番号）。1オクターブずつに分け、低い音（キックなど）も高い音と同じ重みで数える */
const BANDS = [1, 2, 4, 8, 16, 32, 64, WIN / 2];

/** 間引いた音 x の、窓ごとの立ち上がりの強さ（帯ごとの対数の大きさの増え分の合計） */
function onsetStrength(x) {
  const frames = Math.floor((x.length - WIN) / HOP) + 1,
    plan = fftPlan(WIN),
    hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN)),
    re = new Float64Array(WIN),
    im = new Float64Array(WIN),
    prev = new Float64Array(BANDS.length - 1),
    env = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < WIN; i++) {
      re[i] = x[t * HOP + i] * hann[i];
      im[i] = 0;
    }
    fft(plan, re, im);
    let flux = 0;
    for (let b = 0; b < BANDS.length - 1; b++) {
      let p = 0;
      for (let k = BANDS[b]; k < BANDS[b + 1]; k++) p += re[k] * re[k] + im[k] * im[k];
      const m = Math.log1p(100 * p);
      if (t > 0 && m > prev[b]) flux += m - prev[b];
      prev[b] = m;
    }
    env[t] = flux;
  }
  return env;
}

/** 平均を引いた立ち上がり e の、ずらし幅 lag（窓の数・小数）での自己相関 */
function autocorr(e, lag) {
  const l0 = Math.floor(lag),
    fr = lag - l0;
  let s = 0;
  for (let i = l0 + 1; i < e.length; i++) s += e[i] * ((1 - fr) * e[i - l0] + fr * e[i - l0 - 1]);
  return s / (e.length - lag);
}

/** ずらし幅 lag のまわり ±1 窓（1/4 窓刻み）での自己相関のいちばん大きい値 */
function peakNear(e, lag) {
  let best = -Infinity;
  for (let d = -1; d <= 1; d += 0.25) best = Math.max(best, autocorr(e, lag + d));
  return best;
}

/** 自己相関がいちばん強い拍の間隔（窓の数・小数）。60〜240 BPM を 0.5 BPM 刻み → 頂上のまわりを 0.05 BPM 刻みで調べる */
function estimatePeriod(env, fps) {
  const mean = env.reduce((a, b) => a + b, 0) / env.length,
    e = env.map((v) => v - mean),
    lagOf = (bpm) => (fps * 60) / bpm;
  let best = -Infinity,
    arg = 0;
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const v = autocorr(e, lagOf(bpm));
    if (v > best) {
      best = v;
      arg = bpm;
    }
  }
  if (best <= 0) return 0;
  // 3連と迷う：2/3・3/2 の速さとも比べる。1拍だけでなく2拍・4拍あとにも同じ形がくり返す速さを選ぶ
  // （3+3+2 のリズムは、1拍の間隔だけで比べると 2/3 の速さのほうが強く出る）
  const metric = (bpm) => [1, 2, 4].reduce((a, k) => a + peakNear(e, k * lagOf(bpm)), 0);
  let top = metric(arg);
  for (const r of [2 / 3, 3 / 2]) {
    const bpm = Math.round(arg * r * 2) / 2;
    if (bpm < MIN_BPM || bpm > MAX_BPM) continue;
    const v = metric(bpm);
    if (v > top) {
      top = v;
      arg = bpm;
    }
  }
  best = autocorr(e, lagOf(arg));
  // 頂上のまわりを 0.05 BPM 刻みで細かく
  let fine = arg;
  for (let bpm = arg - 0.5; bpm <= arg + 0.5; bpm += 0.05) {
    const v = autocorr(e, lagOf(bpm));
    if (v > best) {
      best = v;
      fine = bpm;
    }
  }
  return lagOf(fine);
}

/** 動的計画法で拍の並び（窓の番号）を選ぶ */
function trackBeats(env, period) {
  const n = env.length,
    score = new Float64Array(n),
    back = new Int32Array(n).fill(-1),
    from = Math.round(2 * period),
    to = Math.max(1, Math.round(period / 2));
  for (let t = 0; t < n; t++) {
    let best = -Infinity,
      arg = -1;
    for (let s = Math.max(0, t - from); s <= t - to; s++) {
      const v = score[s] - TIGHTNESS * Math.log((t - s) / period) ** 2;
      if (v > best) {
        best = v;
        arg = s;
      }
    }
    if (arg >= 0 && best > 0) {
      score[t] = env[t] + best;
      back[t] = arg;
    } else score[t] = env[t];
  }
  // 終わりの拍：点数の山のうち、山の高さの中央値の半分を超える最後のもの
  const peaks = [];
  for (let t = 1; t < n - 1; t++) if (score[t] > score[t - 1] && score[t] >= score[t + 1]) peaks.push(t);
  if (!peaks.length) return [];
  const sorted = peaks.map((t) => score[t]).sort((p, q) => p - q),
    median = sorted[Math.floor(sorted.length / 2)];
  let t = peaks.findLast((p) => score[p] > median / 2);
  const out = [];
  while (t >= 0) {
    out.push(t);
    t = back[t];
  }
  return out.reverse();
}

/** 頭と終わりの、立ち上がりの弱い拍（無音の中に置かれた拍）を落とす */
function trimSilent(beats, env) {
  const near = (t) => Math.max(...[-2, -1, 0, 1, 2].map((d) => env[t + d] || 0)),
    w = beats.map(near),
    limit = 0.5 * Math.sqrt(w.reduce((a, v) => a + v * v, 0) / w.length);
  let a = 0,
    b = beats.length;
  while (a < b && w[a] < limit) a++;
  while (b > a && w[b - 1] < limit) b--;
  return beats.slice(a, b);
}

/** 立ち上がりの、まわり ±2 窓（約12ms）の最大値。拍の位置が少しずれても音を拾えるようにする */
function spread(env) {
  return env.map((_, t) => {
    let m = 0;
    for (let k = t - 2; k <= t + 2; k++) if (env[k] > m) m = env[k];
    return m;
  });
}
/** 窓の番号 t（小数）での値（となりの窓とのあいだは直線でつなぐ） */
const valueAt = (m, t) => {
  const i = Math.floor(t),
    fr = t - i;
  return (m[i] || 0) * (1 - fr) + (m[i + 1] || 0) * fr;
};
const meanAt = (m, frames) => frames.reduce((a, t) => a + valueAt(m, t), 0) / frames.length;

/** 間隔 p・位置 origin の格子の、窓 from〜to にある点 */
function gridPoints(p, origin, from, to) {
  const out = [];
  for (let t = origin + Math.ceil((from - origin) / p) * p; t <= to; t += p) out.push(t);
  return out;
}

/**
 * 間隔 period で拍を刻むとき、拍と拍のまん中の音が、拍の音のどれくらいの割合か（いちばん合う位置で測る）。
 * 1 に近いほど、まん中も拍と同じくらい鳴っている（＝倍の速さが本当の拍）
 */
function halfShare(m, period) {
  let best = -1,
    share = 0;
  for (let o = 0; o < period; o += 0.5) {
    const on = meanAt(m, gridPoints(period, o, 0, m.length - 1)),
      mid = meanAt(m, gridPoints(period, o + period / 2, 0, m.length - 1));
    if (on > best) {
      best = on;
      share = on > 0 ? mid / on : 0;
    }
  }
  return share;
}

/**
 * 追いかけた拍 tracked（窓の番号）に、一定の間隔の格子を当てはめる。
 * 1. 拍に直線（位置 = 始まり + 間隔 × 番号）を当てはめる。外れた拍（音の薄い所でずれた拍など）は除いて当てはめ直す
 * 2. そのまわりを細かく探し、格子の点での立ち上がりの平均がいちばん大きいものを選ぶ
 * 格子の点（窓の番号・小数）の一覧を返す
 */
function fitGrid(m, tracked) {
  const a = tracked[0],
    b = tracked.at(-1);
  let p = (b - a) / (tracked.length - 1),
    o = a;
  for (const tol of [p / 4, p / 8, 3]) {
    const pts = tracked.map((t) => [Math.round((t - o) / p), t]).filter(([k, t]) => Math.abs(t - (o + k * p)) <= tol);
    if (pts.length < 2) break;
    const n = pts.length,
      mk = pts.reduce((s, [k]) => s + k, 0) / n,
      mt = pts.reduce((s, [, t]) => s + t, 0) / n,
      sxx = pts.reduce((s, [k]) => s + (k - mk) ** 2, 0);
    if (!(sxx > 0)) break;
    p = pts.reduce((s, [k, t]) => s + (k - mk) * (t - mt), 0) / sxx;
    o = mt - p * mk;
  }
  const from = Math.max(0, a - p / 2),
    to = Math.min(m.length - 1, b + p / 2),
    count = Math.max(1, (b - a) / p);
  // 追いかけた拍が途中で裏拍へ乗り移ると、当てはめた間隔がずれる。間隔 ±1% を、格子の端で 2 窓ずれる刻みで
  // 広く探し、位置は 1 窓刻みで、格子の点での立ち上がりの平均がいちばん大きいものを選ぶ
  let wide = { score: -1, p, o };
  for (let q = p * (1 - GRID_RANGE); q <= p * (1 + GRID_RANGE); q += 2 / count)
    for (let d = 0; d < q; d++) {
      const score = meanAt(m, gridPoints(q, a + d, from, to));
      if (score > wide.score) wide = { score, p: q, o: a + d };
    }
  p = wide.p;
  o = wide.o;
  // 間隔は、格子の端で ±2 窓ずれる幅を 1/8 窓刻みで。位置は ±2 窓を 1/8 窓刻みで
  let best = { score: -1, p, o };
  for (let dp = -2; dp <= 2; dp += 0.125)
    for (let d = -2; d <= 2; d += 0.125) {
      const q = p + dp / count,
        score = meanAt(m, gridPoints(q, o + d, from, to));
      if (score > best.score) best = { score, p: q, o: o + d };
    }
  return gridPoints(best.p, best.o, from, to);
}

/**
 * 拍の時刻を、近くの音の立ち上がりの位置（1.5ms 刻み）へ寄せる。
 * 立ち上がりの強さは窓の長さだけ遅れて大きくなるので、そのずれを取り除く
 */
function refine(times, x, rate) {
  const B = 16,
    blocks = Math.floor(x.length / B),
    energy = new Float64Array(blocks);
  for (let k = 0; k < blocks; k++) {
    let s = 0;
    for (let i = k * B; i < (k + 1) * B; i++) s += x[i] * x[i];
    energy[k] = s;
  }
  // 寄せるのは ±10ms まで（広げると、近くの別の音（ハイハットなど）へ寄って拍の間隔がばらつく）
  const reach = Math.round((0.01 * rate) / B);
  return times.map((t) => {
    const c = Math.round((t * rate) / B);
    let best = 0,
      arg = -1;
    for (let k = Math.max(1, c - reach); k <= Math.min(blocks - 1, c + reach); k++) {
      const rise = energy[k] - energy[k - 1];
      if (rise > best) {
        best = rise;
        arg = k;
      }
    }
    return arg < 0 ? t : (arg * B) / rate;
  });
}

/** 曲の最初の音が鳴った時刻（秒）。10ms ごとの音の大きさが、大きい所（上から1割）の 1/10 を初めて超えた所 */
function firstSound(x, rate) {
  const B = Math.max(1, Math.round(rate * 0.01)),
    rms = [];
  for (let i = 0; i + B <= x.length; i += B) {
    let s = 0;
    for (let j = i; j < i + B; j++) s += x[j] * x[j];
    rms.push(Math.sqrt(s / B));
  }
  const loud = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * FIRST_SOUND_RANK)] || 0,
    k = rms.findIndex((v) => v > loud * FIRST_SOUND_LEVEL);
  return k < 0 ? 0 : (k * B) / rate;
}

/**
 * イントロに打楽器が無いと、最初の拍が見つからず落ちる。最初の拍の間隔のまま、曲の最初の音の所まで拍を前へ延ばす
 * （最初の音が拍と拍のあいだなら、それより後ろの拍から）
 */
function backToFirstSound(times, start) {
  if (times.length < 2) return times;
  const step = times[1] - times[0],
    head = [];
  for (let t = times[0] - step; t > start - step / 4 && t >= 0; t -= step) head.unshift(t);
  return head.concat(times);
}

/**
 * モノラルの音 samples（-1〜1）から拍の時刻（秒・小さい順）を返す。
 * bpm を渡すと、だいたいその速さで拍を取る（倍・半分の速さに直すとき）。
 * 見つからない（短すぎる・音が無い・拍が2つ未満）ときは空の配列
 */
export function detectBeats(samples, sampleRate, { bpm = 0 } = {}) {
  if (!samples?.length || !(sampleRate > 0) || samples.length / sampleRate < MIN_SECONDS) return [];
  // だいたい 11kHz に間引く（隣り合う値の平均）
  const f = Math.max(1, Math.round(sampleRate / RATE)),
    rate = sampleRate / f,
    x = new Float32Array(Math.floor(samples.length / f));
  for (let i = 0; i < x.length; i++) {
    let s = 0;
    for (let j = 0; j < f; j++) s += samples[i * f + j];
    x[i] = s / f;
  }
  const env = onsetStrength(x),
    sd = Math.sqrt(env.reduce((a, v) => a + v * v, 0) / env.length);
  if (!(sd > 1e-6)) return [];
  for (let i = 0; i < env.length; i++) env[i] /= sd;

  const fps = rate / HOP,
    m = spread(env);
  let period = bpm > 0 ? (fps * 60) / bpm : estimatePeriod(env, fps);
  if (!period) return [];
  if (!(bpm > 0)) {
    // 倍と半分の速さで迷う：速いほう（240 BPM まで）で、拍と拍の間の音が拍の音とほぼ同じくらい鳴っていれば速いほう
    const fastBpm = (fps * 60) / period >= 120 ? (fps * 60) / period : (fps * 120) / period,
      fast = (fps * 60) / fastBpm;
    if (fastBpm <= MAX_BPM) period = halfShare(m, fast * 2) >= FAST_SHARE ? fast : fast * 2;
  }
  const tracked = trimSilent(trackBeats(env, period), env);
  if (tracked.length < 2) return [];
  const toTime = (t) => (t * HOP + WIN / 2) / rate;

  // 一定の BPM の格子が、追いかけた拍と同じくらい音に乗っていれば、格子を使う
  const grid = fitGrid(m, tracked);
  if (grid.length >= 2 && meanAt(m, grid) >= GRID_SHARE * meanAt(m, tracked)) {
    // 格子は等間隔のまま、全体を立ち上がりの位置へずらす（ずらす量は、各点を寄せた量の中央値）
    const g = grid.map(toTime),
      moved = refine(g, x, rate)
        .map((t, i) => t - g[i])
        .sort((p, q) => p - q),
      shift = moved[Math.floor(moved.length / 2)];
    return backToFirstSound(
      g.map((t) => t + shift).filter((t) => t >= 0),
      firstSound(x, rate),
    );
  }
  // テンポが変わる曲：追いかけた拍を、1つずつ立ち上がりの位置へ寄せる
  const times = refine(tracked.map(toTime), x, rate);
  // 寄せた結果、同じ所や逆順になった拍は落とす
  return backToFirstSound(
    times.filter((t, i) => i === 0 || t > times[i - 1] + 0.05),
    firstSound(x, rate),
  );
}
