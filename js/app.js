// 画面全体をつなぐ処理：状態から画面を描き直す・再生・シーク
import { $, setStatus } from './dom.js';
import { state, audio } from './state.js';
import { clamp, val } from './core/util.js';
import { A, point, camera, transition, cameraAt, startTime, cameraTotal, frameOf, outputSize } from './core/camera.js';
import { layoutSheet } from './core/sheet.js';
import { beatList, gridTimes } from './core/beats.js';
import { drawFrame, mapDraw, waveDraw, preview } from './render.js';
import { audioContext, offset, startAudio, stopAudio, audioRefresh } from './audio.js';
import { metroStart, metroStop } from './metronome.js';
import { historyCapture } from './history.js';
import { renderTable, markPlayingRow } from './ui/keyframes.js';
import { beatRefresh } from './ui/timeline.js';
import { renderSheetList } from './ui/files.js';

/** 画像を読み込み済みか */
export function ready() {
  return state.images.length > 0 && state.images.every(({ img }) => img.complete && img.naturalWidth > 0);
}

let sheetFor = null,
  sheetLayout = null;
/** 画像をつないだ絵の大きさと各画像の位置（画素は1枚目の高さが基準） */
export function sheet() {
  if (sheetFor !== state.images) {
    sheetFor = state.images;
    sheetLayout = ready()
      ? layoutSheet(state.images.map(({ img }) => ({ w: img.naturalWidth, h: img.naturalHeight })))
      : null;
  }
  return sheetLayout;
}

/** つないだ絵の縦横比（画像が無ければ出力の縦横比） */
export function aspect() {
  return ready() ? sheet().width / sheet().height : A;
}

/** 今の動画の向きの基準の大きさ（横 1280×720・縦 720×1280） */
export const frame = () => frameOf(state.ratio);

/** 今の画像で地点 p を映すときのカメラ（拡大率 100% = 1枚目がちょうど枠に収まる） */
export const cameraOf = (p) => {
  const s = sheet();
  return camera(p, s.width, s.height, s.parts[0].w, s.height, frame());
};

/** 動画の向きを、プレビューの大きさ・切り替えボタン・書き出しの解像度の表示に出す */
function ratioRefresh() {
  const f = frame();
  if (preview.width !== f.w || preview.height !== f.h) {
    preview.width = f.w;
    preview.height = f.h;
  }
  $('previewPanel').dataset.ratio = state.ratio;
  for (const b of $('ratio').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.ratio === state.ratio));
    b.disabled = state.exporting;
  }
  for (const o of $('res').options) {
    const s = outputSize(state.ratio, +o.value);
    o.textContent = `${o.dataset.name}（${s.w} × ${s.h}）`;
  }
}
export const transitionOf = (p, q, t) => transition(p, q, t, aspect());
/** 時刻 t（秒）のカメラ */
export const at = (t) => cameraAt(state.points, state.firstStart, t, aspect());
/** 地点 i の開始時刻 */
export const startTimeOf = (i) => startTime(state.points, state.firstStart, i);
export const cameraLength = () => cameraTotal(state.points, state.firstStart);

/** 動画の長さ（秒）。BGM の尺に合わせる設定なら BGM の長さ */
export function total() {
  return audio.buffer && ($('audioLength').checked || !state.points.length)
    ? Math.max(0, audio.buffer.duration - offset())
    : cameraLength();
}

export function bpmValue() {
  return clamp(val($('bpm').value, 120) || 120, 20, 400);
}

/** クオンタイズの格子の間隔（秒。BPM で刻むとき） */
export function beatInterval() {
  return (60 / bpmValue()) * state.grid;
}

/** BPM で刻むときの1拍目の位置（動画の秒） */
export function beatOriginValue() {
  return clamp(val($('beatOrigin').value), 0, 3600);
}

/** 検出した拍に合わせているか（検出した拍が2つ以上あるときだけ） */
export const detectedMode = () => $('beatMode').checked && state.beatTimes.length >= 2;

/** 動画の 0〜end 秒の拍（拍の線・クリック音・格子の元。core/beats.js） */
export function beats(end = total()) {
  return beatList(
    {
      mode: detectedMode() ? 'detected' : 'bpm',
      bpm: bpmValue(),
      origin: beatOriginValue(),
      times: state.beatTimes,
      first: state.beatFirst,
      offset: offset(),
    },
    end,
  );
}

/** クオンタイズの格子（動画の秒の一覧）。地点が動画の後ろにはみ出しても吸い付けるよう、少し先まで作る */
export function gridList() {
  return gridTimes(beats(Math.max(total(), cameraLength()) + 60), state.grid);
}

/** 再生位置を t にして、時計・シークバー・波形を更新する */
export function clock(t) {
  state.current = clamp(t, 0, total());
  $('scrub').max = Math.max(0.01, total());
  $('scrub').value = state.current;
  $('clock').textContent = `${state.current.toFixed(2)} / ${total().toFixed(2)} 秒`;
  waveDraw();
}

/** 状態に合わせて画面全体を描き直す（編集の履歴もここで記録する） */
export function sync() {
  beatRefresh();
  const { points, selected, exporting } = state;
  const p = points[selected];
  $('pointTitle').textContent = p ? `地点 ${selected + 1}` : '地点を選択';
  $('mapEmpty').hidden = ready();
  $('addImage').hidden = !ready();
  renderSheetList();
  for (const k of [
    'zoom',
    'zoomN',
    'rotation',
    'rotationN',
    'hold',
    'travel',
    'ease',
    'zoomEase',
    'rotationEase',
    'curve',
    'curveN',
    'remove',
    'up',
    'down',
    'duplicate',
    'fit',
  ])
    $(k).disabled = !p || exporting;
  if (p) {
    $('zoom').value = $('zoomN').value = p.z;
    $('rotation').value = $('rotationN').value = p.r;
    // 拍に合わせた時間は割り切れないことがあるので、表示だけ3桁に丸める（値はそのまま）
    $('hold').value = +p.hold.toFixed(3);
    $('travel').value = +p.travel.toFixed(3);
    $('ease').value = p.ease;
    $('zoomEase').value = p.zoomEase || 'same';
    $('rotationEase').value = p.rotationEase || 'same';
    $('curve').value = $('curveN').value = p.curve || 0;
  }
  $('up').disabled = selected <= 0 || exporting;
  $('down').disabled = selected < 0 || selected >= points.length - 1 || exporting;
  renderTable();
  ratioRefresh();
  mapDraw();
  drawFrame(preview, p || point());
  clock(p ? startTimeOf(selected) : 0);
  audioRefresh();
  historyCapture();
}

/** 再生を止める */
export function pause() {
  const wasPlaying = state.playing;
  metroStop();
  state.playToken++;
  state.playing = false;
  cancelAnimationFrame(state.raf);
  stopAudio();
  playButton(false);
  markPlayingRow(null);
  // 再生を止めたら、止めた時刻の地点を選ぶ
  if (wasPlaying && state.points.length) {
    let i = 0;
    while (i + 1 < state.points.length && startTimeOf(i + 1) <= state.current + 1e-6) i++;
    if (state.selected !== i) {
      state.selected = i;
      sync();
    }
  }
}

/** 再生ボタンの見た目を、再生中なら「一時停止」にする */
function playButton(playing) {
  const b = $('play');
  b.setAttribute('aria-label', playing ? '一時停止' : '再生');
  b.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
}

export function select(i) {
  pause();
  state.selected = i;
  sync();
}

/** 選んでいる地点の値を変える */
export function update(key, value) {
  if (state.selected < 0 || state.exporting) return;
  pause();
  state.points[state.selected][key] = value;
  sync();
}

/** 再生位置を t に動かす（autoplay なら続けて再生） */
export function seekTo(t, autoplay) {
  if (state.exporting) return;
  const d = total();
  pause();
  clock(clamp(t, 0, d));
  const p = at(state.current);
  drawFrame(preview, p);
  mapDraw(p);
  if (autoplay && state.current < d - 0.01) play();
}

/** 再生と一時停止を切り替える */
export async function play() {
  if (state.exporting) return;
  if ((!state.points.length && !audio.buffer) || total() <= 0) {
    setStatus('BGMを読み込むか、地点を追加してください');
    return;
  }
  if (state.playing) {
    pause();
    return;
  }
  if (state.current >= total() - 0.01) state.current = 0;
  const token = ++state.playToken;
  state.playing = true;
  playButton(true);
  try {
    // BGM かクリック音を鳴らすときは、音の時計に合わせて進める
    const useAudioClock = !!audio.buffer || $('metro').checked;
    if (useAudioClock) {
      await audioContext().resume();
      if (token !== state.playToken || !state.playing) return;
    }
    // 再生速度 rate：時計が 1 秒進むと、動画は rate 秒進む
    const base = state.current,
      rate = state.speed,
      now = () => (useAudioClock ? audio.ac.currentTime : performance.now() / 1000),
      start = now();
    if (audio.buffer) startAudio(base, audio.ac.destination, rate);
    metroStart(base, start, useAudioClock, rate);
    const tick = () => {
      if (!state.playing || token !== state.playToken) return;
      const t = Math.min(total(), base + (now() - start) * rate);
      clock(t);
      const p = at(t);
      drawFrame(preview, p);
      mapDraw(p);
      markPlayingRow(t);
      if (t >= total()) pause();
      else state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  } catch (e) {
    pause();
    setStatus('BGM再生エラー：' + e.message);
  }
}

/** 先頭に戻る */
export function rewind() {
  if (state.exporting) return;
  pause();
  clock(0);
  drawFrame(preview, at(0));
  mapDraw(at(0));
}
