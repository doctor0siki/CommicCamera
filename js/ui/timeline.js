// プレビューの再生操作と、BGM・波形タイムライン・BPM のパネル
import { $, setStatus } from '../dom.js';
import { state, audio } from '../state.js';
import { clamp } from '../core/util.js';
import { quantize } from '../core/timing.js';
import { total, at, sync, pause, play, rewind, seekTo, bpmValue, beatInterval } from '../app.js';
import { drawFrame, mapDraw, waveDraw, preview, wave } from '../render.js';
import { offset, audioRefresh, clearAudio, loadAudio } from '../audio.js';
import { metroReset } from '../metronome.js';
import { historyCapture } from '../history.js';
import { changeStart } from './keyframes.js';
import { readAsDataURL } from './files.js';

/** BPM の表示を更新する */
export function beatRefresh() {
  $('beatStatus').textContent = '';
  $('beatInfo').textContent = `${beatInterval().toFixed(3)} 秒 / 地点`;
  $('quantize').disabled = state.exporting;
  $('quantize').title =
    state.points.length === 0
      ? '地点を追加してからクオンタイズできます'
      : '曲の頭から1拍ごとの格子で、各地点の開始時刻をいちばん近い拍にそろえます（停止時間は変えません）';
}

/** 全地点の開始時刻を、曲の頭から1拍単位のいちばん近い拍にそろえる */
function quantizeAll() {
  if (state.exporting) return;
  pause();
  const { points } = state;
  if (!points.length) {
    setStatus('地点を追加してからクオンタイズできます');
    return;
  }
  state.firstStart = quantize(points, state.firstStart, 60 / bpmValue());
  sync();
  $('beatStatus').textContent = `${points.length} 地点を最寄りの拍（${bpmValue()} BPM）にそろえました`;
  setStatus($('beatStatus').textContent);
}

export function bindTimeline() {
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
  $('removeAudio').onclick = clearAudio;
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
  $('stamp').onclick = () => {
    if (state.selected < 0 || state.exporting) return;
    changeStart(state.selected, state.current);
  };

  // BPM
  $('quantize').onclick = quantizeAll;
  // 打っている最中も拍線と地点間隔を合わせる（Undo の記録は確定したときだけ）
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
  $('beats').onchange = () => {
    beatRefresh();
    waveDraw();
    historyCapture();
  };
  $('autoBeat').onchange = historyCapture;

  // クリック音
  $('metro').onchange = metroReset;
  $('metroVolume').oninput = () => {
    $('metroVolText').textContent = $('metroVolume').value + '%';
  };
}
