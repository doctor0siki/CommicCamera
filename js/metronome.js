// BPM のクリック音（試聴専用・動画には入らない）
import { $ } from './dom.js';
import { state, audio } from './state.js';
import { audioContext } from './audio.js';
import { total, bpmValue } from './app.js';

let timer = 0,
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

function click(when, accent) {
  const ac = audio.ac;
  const n = ac.createOscillator(),
    g = ac.createGain(),
    v = (+$('metroVolume').value / 100) * 0.25;
  n.type = 'triangle';
  n.frequency.setValueAtTime(accent ? 1500 : 980, when);
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(v, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
  n.connect(g);
  g.connect(ac.destination);
  nodes.add(n);
  n.onended = () => {
    nodes.delete(n);
    n.disconnect();
    g.disconnect();
  };
  n.start(when);
  n.stop(when + 0.045);
}

/** 0.12 秒先までのクリック音を予約する（25ms ごとに呼ぶ） */
function schedule() {
  if (!state.playing || state.exporting || !$('metro').checked || !audio.ac || audio.ac.state !== 'running') return;
  const { firstStart } = state;
  const t0 = now(),
    beat = 60 / bpmValue(),
    end = total();
  if (next === null) next = Math.ceil((t0 - firstStart - 0.008) / beat);
  while (firstStart + next * beat < t0 - 0.025) next++;
  while (firstStart + next * beat <= t0 + 0.12 && firstStart + next * beat < end) {
    const t = firstStart + next * beat;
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
