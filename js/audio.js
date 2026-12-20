// BGM の読み込み・再生
import { $ } from './dom.js';
import { state, audio } from './state.js';
import { clamp, val } from './core/util.js';
import { buildPeaks } from './core/peaks.js';
import { formats, formatLabel } from './core/formats.js';
import { pause, clock, total, cameraLength } from './app.js';
import { waveDraw } from './render.js';
import { beatRefresh } from './ui/timeline.js';

export function audioContext() {
  if (!audio.ac) audio.ac = new (window.AudioContext || window.webkitAudioContext)();
  return audio.ac;
}

/** 音源の開始位置（秒） */
export function offset() {
  return audio.buffer ? clamp(val($('audioOffset').value), 0, Math.max(0, audio.buffer.duration - 0.01)) : 0;
}

export function stopAudio() {
  if (audio.source) {
    try {
      audio.source.stop();
    } catch {
      /* すでに止まっている */
    }
    try {
      audio.source.disconnect();
    } catch {
      /* すでに外れている */
    }
    audio.source = null;
  }
  if (audio.gain) {
    try {
      audio.gain.disconnect();
    } catch {
      /* すでに外れている */
    }
    audio.gain = null;
  }
}

/** 動画の時刻 t から BGM を destination へ流す（rate = 再生速度。書き出しはいつも 1） */
export function startAudio(t, destination, rate = 1) {
  stopAudio();
  if (!audio.buffer) return;
  const off = offset() + t;
  if (off >= audio.buffer.duration) return;
  audio.source = audio.ac.createBufferSource();
  audio.source.buffer = audio.buffer;
  audio.source.playbackRate.value = rate;
  audio.gain = audio.ac.createGain();
  audio.gain.gain.value = +$('volume').value / 100;
  audio.source.connect(audio.gain);
  audio.gain.connect(destination);
  audio.source.start(0, off);
}

/** BGM まわりの表示を更新する */
export function audioRefresh() {
  const b = audio.buffer;
  $('audioName').textContent = b ? audio.name : '未設定';
  $('removeAudio').disabled = !b || state.exporting;
  $('audioOffset').max = b ? Math.max(0, b.duration - 0.01) : 0;
  $('volText').textContent = $('volume').value + '%';
  $('audioInfo').textContent = b
    ? `BGM ${b.duration.toFixed(2)} 秒 ｜ カメラ経路 ${cameraLength().toFixed(2)} 秒 ｜ 動画 ${total().toFixed(2)} 秒`
    : 'BGMを読み込むと波形が表示されます。';
  $('format').textContent = formatLabel(formats(!!b && $('includeAudio').checked));
  beatRefresh();
  clock(state.current);
  waveDraw();
}

/** 検出した拍を消して、BPM で刻むに戻す（BGM を外す・別の BGM を開くとき） */
function forgetBeats() {
  state.beatTimes = [];
  state.beatFirst = 0;
  $('beatMode').checked = false;
}

export function clearAudio() {
  audio.loadToken++;
  pause();
  forgetBeats();
  audio.buffer = null;
  audio.data = '';
  audio.name = '';
  audio.peaks = null;
  $('audioOffset').value = 0;
  audioRefresh();
}

/** dataURL の音声を読み込んで BGM にする */
export async function loadAudio(data, name) {
  const token = ++audio.loadToken;
  pause();
  const bytes = await (await fetch(data)).arrayBuffer(),
    b = await audioContext().decodeAudioData(bytes);
  if (token !== audio.loadToken) return;
  forgetBeats();
  audio.buffer = b;
  audio.data = data;
  audio.name = name || 'BGM';
  audio.peaks = buildPeaks(b);
  $('audioOffset').value = 0;
  audioRefresh();
}
