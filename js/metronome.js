// BPM のクリック音（試聴専用・動画には入らない）
import { $ } from './dom.js';
import { state, audio } from './state.js';
import { audioContext } from './audio.js';
import { total, bpmValue } from './app.js';
import { clickShape, shaperCurve } from './core/click.js';

let timer = 0,
  limiter = null,
  nodes = new Set(),
  base = 0,
  epoch = 0,
  usesAudioClock = false,
  next = null;

export function metroStop() {
  clearInterval(timer);
  timer = 0;
  next = null;
  for (const n of nodes) {
    try {
      n.stop();
      n.disconnect();
    } catch {
      /* すでに止まっている */
    }
  }
  nodes.clear();
}

/** 今の動画の時刻（秒） */
function now() {
  return base + (usesAudioClock ? audio.ac.currentTime : performance.now() / 1000) - epoch;
}

/** クリック音の出口：大きくしても割れないよう、上限で抑える */
function output(ac) {
  if (!limiter || limiter.context !== ac) {
    limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.05;
    limiter.connect(ac.destination);
  }
  return limiter;
}

function click(when, accent) {
  const ac = audio.ac;
  // 100% を超えた分は、歪みで太く・響きを長くして大きく聞かせる（山の高さは上限のまま）
  const s = clickShape(+$('metroVolume').value),
    n = ac.createOscillator(),
    g = ac.createGain(),
    shaper = ac.createWaveShaper();
  n.type = 'triangle';
  n.frequency.setValueAtTime(accent ? 1500 : 980, when);
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(s.gain, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + s.decay);
  shaper.curve = shaperCurve(s.drive);
  n.connect(g);
  g.connect(shaper);
  shaper.connect(output(ac));
  nodes.add(n);
  n.onended = () => {
    nodes.delete(n);
    n.disconnect();
    g.disconnect();
    shaper.disconnect();
  };
  n.start(when);
  n.stop(when + s.decay + 0.01);
}

/** 0.12 秒先までのクリック音を予約する（25ms ごとに呼ぶ）。拍は曲の頭（0秒）から刻む */
function schedule() {
  if (!state.playing || state.exporting || !$('metro').checked || !audio.ac || audio.ac.state !== 'running') return;
  const t0 = now(),
    beat = 60 / bpmValue(),
    end = total();
  if (next === null) next = Math.ceil((t0 - 0.008) / beat);
  while (next * beat < t0 - 0.025) next++;
  while (next * beat <= t0 + 0.12 && next * beat < end) {
    const t = next * beat;
    if (t >= 0 && +$('metroVolume').value > 0) click(audio.ac.currentTime + Math.max(0.002, t - t0), next % 4 === 0);
    next++;
  }
}

/** 再生位置 startAt・時計の起点 clockEpoch からクリック音を鳴らし始める */
export function metroStart(startAt, clockEpoch, useAudioClock) {
  metroStop();
  base = startAt;
  epoch = clockEpoch;
  usesAudioClock = useAudioClock;
  if ($('metro').checked) {
    schedule();
    timer = setInterval(schedule, 25);
  }
}

/** 設定が変わったとき、鳴らし直す */
export function metroReset() {
  metroStop();
  if (!state.playing || state.exporting || !$('metro').checked) return;
  audioContext()
    .resume()
    .then(() => {
      if (!state.playing || state.exporting || !$('metro').checked || timer) return;
      schedule();
      timer = setInterval(schedule, 25);
    })
    .catch(() => {});
}
