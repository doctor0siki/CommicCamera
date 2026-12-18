// プレビューの再生操作と、BGM・波形タイムライン・BPM のパネル
import { $, setStatus } from '../dom.js';
import { state, audio } from '../state.js';
import { clamp } from '../core/util.js';
import { fitBeat } from '../core/camera.js';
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
  $('alignBeat').disabled = state.exporting;
  $('alignBeat').title =
    state.points.length === 0
      ? '最初の地点を追加してから均等配置できます'
      : '最初の地点を基準に既存・新規地点を拍間隔に設定します';
}

/** 全地点を BPM の間隔で並べ直す（1番の地点が基準） */
function alignBeat() {
  if (state.exporting) return;
  pause();
  $('autoBeat').checked = true;
  const { points } = state;
  if (!points.length) {
    beatRefresh();
    historyCapture();
    $('beatStatus').textContent = 'BPM自動配置をONにしました。画像上をクリックして最初の地点を追加してください。';
    setStatus($('beatStatus').textContent);
    return;
  }
  const interval = beatInterval();
  points.slice(0, -1).forEach((p) => fitBeat(p, interval));
  if (points.length === 1) fitBeat(points[0], interval);
  sync();
  $('beatStatus').textContent =
    points.length === 1
      ? `地点1の ${state.firstStart.toFixed(2)} 秒を基準に設定しました。次の地点から ${interval.toFixed(3)} 秒間隔で追加されます。`
      : `地点1の ${state.firstStart.toFixed(2)} 秒を基準に ${bpmValue()} BPM / ${$('beats').value}拍間隔で ${points.length} 地点を配置しました`;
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
  $('audioPlay').onclick = play;
  $('rewind').onclick = $('audioRewind').onclick = $('stop').onclick = rewind;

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

  // 波形をクリックした位置へ（設定によってはそのまま再生）
  wave.onpointerdown = (e) => {
    if (state.exporting || total() <= 0) return;
    const r = wave.getBoundingClientRect();
    seekTo(clamp((e.clientX - r.left) / r.width, 0, 1) * total(), $('seekPlay').checked || state.playing);
  };
  $('stamp').onclick = () => {
    if (state.selected < 0 || state.exporting) return;
    changeStart(state.selected, state.current);
  };

  // BPM
  $('alignBeat').onclick = alignBeat;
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
