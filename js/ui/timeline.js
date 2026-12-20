// プレビューの再生操作と、BGM・波形タイムライン・BPM のパネル
import { $, setStatus, confirmAction } from '../dom.js';
import { state, audio } from '../state.js';
import { clamp } from '../core/util.js';
import { quantize } from '../core/timing.js';
import { total, at, sync, pause, play, rewind, seekTo, bpmValue, beatInterval } from '../app.js';
import { drawFrame, mapDraw, waveDraw, preview, wave } from '../render.js';
import { offset, audioRefresh, clearAudio, loadAudio } from '../audio.js';
import { metroReset } from '../metronome.js';
import { historyCapture } from '../history.js';
import { readAsDataURL } from './files.js';

/** 音符のボタンの名前（拍の数 → 名前） */
export const GRID_NAMES = { 0.5: '8分音符', 1: '4分音符', 2: '2分音符', 4: '全音符', 8: '2小節', 16: '4小節' };

/** BPM・クオンタイズの表示を更新する */
export function beatRefresh() {
  $('beatStatus').textContent = '';
  $('beatInfo').textContent = `格子 ${beatInterval().toFixed(3)} 秒`;
  $('quantize').disabled = state.exporting;
  for (const b of $('grid').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(+b.dataset.beats === state.grid));
    b.disabled = state.exporting;
  }
}

/** 全地点の開始時刻を、曲の頭からの格子のいちばん近い所にそろえる */
function quantizeAll() {
  const { points } = state;
  if (!points.length) return;
  state.firstStart = quantize(points, state.firstStart, beatInterval());
  sync();
  $('beatStatus').textContent =
    `${points.length} 地点を${GRID_NAMES[state.grid]}の格子（${bpmValue()} BPM）にそろえました`;
  setStatus($('beatStatus').textContent);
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
    const r = wave.getBoundingClientRect();
    seekTo(clamp((e.clientX - r.left) / r.width, 0, 1) * total(), false);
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
