// プレビューの再生操作と、BGM・波形タイムライン・BPM のパネル
import { $, setStatus, confirmAction } from '../dom.js';
import { state, audio } from '../state.js';
import { clamp } from '../core/util.js';
import { quantize } from '../core/timing.js';
import { detectBeats } from '../core/beattrack.js';
import { alignFirst, nearestIndex, shiftFirst, shiftOrigin } from '../core/beats.js';
import { ZOOMS, zoomStep, viewOf, keepAt } from '../core/view.js';
import {
  total,
  at,
  sync,
  pause,
  play,
  rewind,
  seekTo,
  bpmValue,
  beatInterval,
  beatOriginValue,
  detectedMode,
  beats,
  gridList,
} from '../app.js';
import { drawFrame, mapDraw, waveDraw, preview, wave } from '../render.js';
import { offset, audioRefresh, clearAudio, loadAudio } from '../audio.js';
import { metroReset } from '../metronome.js';
import { historyCapture } from '../history.js';
import { readAsDataURL } from './files.js';

/** 音符のボタンの名前（拍の数 → 名前） */
export const GRID_NAMES = { 0.5: '8分音符', 1: '4分音符', 2: '2分音符', 4: '全音符', 8: '2小節', 16: '4小節' };

/** ⌘（Ctrl）＋ホイールで1段変えるまでにためる量 */
const WHEEL_STEP = 50;

/** 再生速度のボタンと、波形の拡大・縮小のボタンの状態 */
function waveToolsRefresh() {
  for (const b of $('speed').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(+b.dataset.speed === state.speed));
    b.disabled = state.exporting;
  }
  const none = total() <= 0 || state.exporting;
  $('waveIn').disabled = none || state.waveZoom >= ZOOMS.at(-1);
  $('waveOut').disabled = none || state.waveZoom <= ZOOMS[0];
}

/** 検出した拍の平均の BPM（小数第1位まで） */
function averageBpm(times) {
  return Math.round(((60 * (times.length - 1)) / (times.at(-1) - times[0])) * 10) / 10;
}

/** BPM・拍の刻み方・クオンタイズの表示を更新する */
export function beatRefresh() {
  const detected = detectedMode(),
    busy = state.exporting;
  $('beatStatus').textContent = '';
  $('beatInfo').textContent = detected
    ? `検出した拍 ${state.beatTimes.length} ｜ 平均 ${averageBpm(state.beatTimes)} BPM`
    : `格子 ${beatInterval().toFixed(3)} 秒`;
  $('detectBeats').disabled = !audio.buffer || busy;
  $('beatMode').disabled = state.beatTimes.length < 2 || busy;
  if (state.beatTimes.length < 2) $('beatMode').checked = false;
  // 検出した拍に合わせているあいだは、BPM と1拍目の位置は検出した拍から決まる
  // （1拍目の欄には選んでいる拍の時刻を出す。OFF にすると、その位置から BPM で刻む）
  if (detected) $('beatOrigin').value = +Math.max(0, state.beatTimes[state.beatFirst] - offset()).toFixed(3);
  $('bpm').disabled = $('beatOrigin').disabled = detected || busy;
  $('setDownbeat').disabled = busy;
  $('downbeatPrev').disabled = busy;
  $('downbeatNext').disabled = busy;
  waveToolsRefresh();
  $('quantize').disabled = state.exporting;
  for (const b of $('grid').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(+b.dataset.beats === state.grid));
    b.disabled = state.exporting;
  }
}

/** 全地点の開始時刻を、拍の格子のいちばん近い所にそろえる */
function quantizeAll() {
  const { points } = state;
  if (!points.length) return;
  state.firstStart = quantize(points, state.firstStart, gridList());
  sync();
  $('beatStatus').textContent =
    `${points.length} 地点を${GRID_NAMES[state.grid]}の格子（${detectedMode() ? '検出した拍' : `${bpmValue()} BPM`}）にそろえました`;
  setStatus($('beatStatus').textContent);
}

/**
 * 拍（刻み方・1拍目・検出した拍）が変わったあと：クオンタイズが ON なら全地点をそろえ直し、
 * 画面とクリック音を合わせる。Undo は1回分にまとめて記録する（sync が記録する）
 */
function beatsChanged(message) {
  pause();
  if ($('quantize').checked && state.points.length) quantizeAll();
  else sync();
  metroReset();
  if (message) setStatus(message);
}

/** BGM を1チャンネルにまとめる（左右の平均） */
function mono(b) {
  const out = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += d[i] / b.numberOfChannels;
  }
  return out;
}

export function bindTimeline() {
  // 窓や枠の大きさが変わったら、波形を今の大きさで描き直す（文字が伸びないように）
  new ResizeObserver(() => waveDraw()).observe(wave);

  // シークバー：つまんでいるあいだは止め、離したら元が再生中なら再開
  let resume = false;
  $('scrub').onpointerdown = () => {
    resume = state.playing;
    pause();
  };
  $('scrub').oninput = (e) => {
    if (state.exporting) return;
    seekTo(+e.target.value, false);
  };
  $('scrub').onchange = () => {
    if (!state.exporting && resume && state.current < total() - 0.01) play();
    resume = false;
  };
  $('play').onclick = play;
  $('rewind').onclick = $('stop').onclick = rewind;

  // プレビューの全画面（Esc でも戻る）
  $('previewFullscreen').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : $('previewPanel').requestFullscreen();
  document.addEventListener('fullscreenchange', () => {
    const on = document.fullscreenElement === $('previewPanel'),
      b = $('previewFullscreen');
    b.setAttribute('aria-label', on ? '全画面を終了' : 'プレビューを全画面にする');
    b.querySelector('use').setAttribute('href', on ? '#i-shrink' : '#i-fit');
  });

  // BGM
  $('openAudio').onclick = () => $('audioFile').click();
  $('audioFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f || state.exporting) return;
    try {
      setStatus('BGMを解析中…');
      await loadAudio(await readAsDataURL(f), f.name);
      setStatus('BGMを読み込みました');
    } catch (err) {
      setStatus('BGMを開けません：' + err.message);
    } finally {
      $('audioFile').value = '';
    }
  };
  $('removeAudio').onclick = async () => {
    if (!audio.buffer || state.exporting) return;
    if (await confirmAction(`BGM（${audio.name}）を外します`, '外す', false)) clearAudio();
  };
  $('volume').oninput = () => {
    if (audio.gain) audio.gain.gain.value = +$('volume').value / 100;
    $('volText').textContent = $('volume').value + '%';
  };
  for (const id of ['audioOffset', 'audioLength', 'includeAudio'])
    $(id).onchange = () => {
      pause();
      $('audioOffset').value = offset();
      audioRefresh();
      drawFrame(preview, at(state.current));
      mapDraw(at(state.current));
    };

  // 波形をクリックした位置の画面を表示する（再生はしない。再生中なら止める。再生は Space か再生ボタン）
  wave.onpointerdown = (e) => {
    if (state.exporting || total() <= 0) return;
    const r = wave.getBoundingClientRect(),
      { from, span } = viewOf(total(), state.waveZoom, state.waveStart);
    seekTo(from + clamp((e.clientX - r.left) / r.width, 0, 1) * span, false);
  };

  // 波形の拡大・縮小（−・＋は再生位置を真ん中に）
  const zoomTo = (z, t, frac) => {
    state.waveZoom = z;
    state.waveStart = keepAt(t, frac, total(), z);
    waveDraw();
    waveToolsRefresh();
  };
  $('waveIn').onclick = () => zoomTo(zoomStep(state.waveZoom, 1), state.current, 0.5);
  $('waveOut').onclick = () => zoomTo(zoomStep(state.waveZoom, -1), state.current, 0.5);
  // ⌘（Ctrl）＋ホイール・ピンチ：マウスの下の時刻を動かさずに拡大・縮小。横スクロール（Shift＋ホイール）：範囲を動かす
  let wheelSum = 0;
  wave.addEventListener(
    'wheel',
    (e) => {
      const d = total();
      if (d <= 0) return;
      const r = wave.getBoundingClientRect(),
        frac = clamp((e.clientX - r.left) / r.width, 0, 1),
        { from, span } = viewOf(d, state.waveZoom, state.waveStart);
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // ピンチは細かい量が続けて来るので、ある程度たまったら1段変える
        wheelSum += e.deltaY;
        if (Math.abs(wheelSum) < WHEEL_STEP) return;
        const z = zoomStep(state.waveZoom, wheelSum < 0 ? 1 : -1);
        wheelSum = 0;
        if (z !== state.waveZoom) zoomTo(z, from + frac * span, frac);
        return;
      }
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (!dx || state.waveZoom <= 1) return;
      e.preventDefault();
      state.waveStart = viewOf(d, state.waveZoom, from + (dx / r.width) * span).from;
      waveDraw();
    },
    { passive: false },
  );

  // 再生速度：再生中に変えたら、その位置から新しい速度で続ける
  for (const b of $('speed').querySelectorAll('button'))
    b.onclick = () => {
      if (state.exporting) return;
      const was = state.playing;
      if (was) pause();
      state.speed = +b.dataset.speed;
      waveToolsRefresh();
      if (was) play();
    };

  // 動画の向き：地点の数字はそのままで、枠・プレビュー・書き出しの形だけが変わる（Undo で戻せる）
  for (const b of $('ratio').querySelectorAll('button'))
    b.onclick = () => {
      if (state.exporting || state.ratio === b.dataset.ratio) return;
      state.ratio = b.dataset.ratio;
      sync();
      setStatus(b.dataset.ratio === '9:16' ? '縦 9:16（ショート用）にしました' : '横 16:9 にしました');
    };

  // クオンタイズ：ON にしたら全地点をそろえる。OFF にしても、そろえた地点はそのまま
  $('quantize').onchange = () => {
    if (state.exporting) return;
    pause();
    if ($('quantize').checked && state.points.length) quantizeAll();
    else historyCapture();
  };
  for (const b of $('grid').querySelectorAll('button'))
    b.onclick = () => {
      if (state.exporting) return;
      state.grid = +b.dataset.beats;
      beatRefresh();
      waveDraw();
      historyCapture();
    };

  // 拍を自動で検出（調べているあいだに画面が固まらないよう、お知らせを出してから調べる）
  $('detectBeats').onclick = async () => {
    if (!audio.buffer || state.exporting) return;
    pause();
    const b = audio.buffer;
    setStatus('拍を検出中…');
    await new Promise((r) => setTimeout(r, 30));
    if (b !== audio.buffer) return;
    const times = detectBeats(mono(b), b.sampleRate);
    if (times.length < 2) {
      setStatus('拍が見つかりませんでした（今の刻み方のままです）');
      return;
    }
    // それまでの1拍目（音源の秒）にいちばん近い拍を、新しい1拍目にする
    const keep = detectedMode() ? state.beatTimes[state.beatFirst] : beatOriginValue() + offset();
    // BPM で刻むときに1拍目の位置を決めていて（0 秒より後ろ）、そこが拍と拍のあいだなら、そこに拍が来るよう検出した拍をずらす
    const aligned =
      !detectedMode() && beatOriginValue() > 0 ? alignFirst(times, keep) : { times, first: nearestIndex(times, keep) };
    state.beatTimes = aligned.times;
    state.beatFirst = aligned.first;
    $('beatMode').checked = true;
    $('bpm').value = averageBpm(state.beatTimes);
    beatsChanged(
      `拍を ${state.beatTimes.length} 個見つけました（平均 ${averageBpm(state.beatTimes)} BPM）。1拍目は ${Math.max(0, state.beatTimes[state.beatFirst] - offset()).toFixed(2)} 秒`,
    );
  };
  // 検出した拍に合わせる ON / OFF（OFF にすると、今の BPM と1拍目の位置で刻む）
  $('beatMode').onchange = () => {
    if (state.exporting) return;
    beatsChanged();
  };
  // 1拍目の位置：打っている最中も拍線と格子を合わせる（Undo の記録とクオンタイズは確定したとき）
  $('beatOrigin').oninput = () => {
    waveDraw();
    metroReset();
  };
  $('beatOrigin').onchange = () => {
    $('beatOrigin').value = beatOriginValue();
    beatsChanged();
  };
  // ここを1拍目に：BPM で刻むときは再生位置を1拍目の位置に、検出した拍のときは再生位置にいちばん近い拍を1拍目に
  // 1拍目を1拍前へ・後ろへ（4拍ごとの濃い線＝小節の頭が1拍ずつ動く）
  const shiftDownbeat = (dir) => {
    if (state.exporting) return;
    if (detectedMode()) {
      state.beatFirst = shiftFirst(state.beatFirst, state.beatTimes.length, dir);
      beatsChanged(`${(state.beatTimes[state.beatFirst] - offset()).toFixed(2)} 秒の拍を1拍目にしました`);
    } else {
      const o = shiftOrigin(beatOriginValue(), 60 / bpmValue(), dir);
      $('beatOrigin').value = o;
      beatsChanged(`${o.toFixed(2)} 秒を1拍目にしました`);
    }
  };
  $('downbeatPrev').onclick = () => shiftDownbeat(-1);
  $('downbeatNext').onclick = () => shiftDownbeat(1);

  $('setDownbeat').onclick = () => {
    if (state.exporting) return;
    const t = state.current;
    if (detectedMode()) {
      const list = beats();
      if (!list.length) return;
      const near = list.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), list[0]);
      // 番号 n は今の1拍目から数えた番号なので、その分だけ1拍目をずらす（検出した範囲の中に収める）
      state.beatFirst = clamp(state.beatFirst + near.n, 0, state.beatTimes.length - 1);
      beatsChanged(`${near.t.toFixed(2)} 秒の拍を1拍目にしました`);
    } else {
      $('beatOrigin').value = +t.toFixed(3);
      beatsChanged(`${t.toFixed(2)} 秒を1拍目にしました`);
    }
  };

  // BPM
  // 打っている最中も拍線と格子を合わせる（Undo の記録は確定したときだけ）
  $('bpm').oninput = () => {
    beatRefresh();
    waveDraw();
    metroReset();
  };
  $('bpm').onchange = () => {
    $('bpm').value = bpmValue();
    beatRefresh();
    waveDraw();
    metroReset();
    historyCapture();
  };

  // クリック音
  $('metro').onchange = metroReset;
  $('metroVolume').oninput = () => {
    $('metroVolText').textContent = $('metroVolume').value + '%';
  };
}
