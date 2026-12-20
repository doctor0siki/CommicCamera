// 動画の書き出し（canvas の映像と BGM を MediaRecorder で録画する）
import { $, setStatus } from '../dom.js';
import { state, audio } from '../state.js';
import { formats, formatLabel } from '../core/formats.js';
import { outputSize } from '../core/camera.js';
import { ready, total, at, sync, pause, clock } from '../app.js';
import { drawFrame, preview } from '../render.js';
import { audioContext, startAudio, stopAudio, audioRefresh } from '../audio.js';
import { historyButtons } from '../history.js';
import { saveFile } from './files.js';

/** 書き出し中に触れないようにする操作 */
const LOCKED = [
  'mapEmpty',
  'addImage',
  'loadProject',
  'saveProject',
  'addMode',
  'moveMode',
  'clear',
  'play',
  'stop',
  'scrub',
  'res',
  'fps',
  'export',
  'openAudio',
  'removeAudio',
  'volume',
  'audioOffset',
  'audioLength',
  'includeAudio',
  'rewind',
  'bpm',
  'quantize',
  'metro',
  'metroVolume',
];

function lock(on) {
  state.exporting = on;
  for (const id of LOCKED) $(id).disabled = on;
  historyButtons();
  $('cancel').hidden = !on;
  $('progress').classList.toggle('show', on);
  sync();
  if (!on) audioRefresh();
}

async function exportVideo() {
  if (state.exporting || state.imageReplacing || !ready() || !state.points.length || total() <= 0) {
    setStatus('地点を追加して、停止・移動時間を設定してください');
    return;
  }
  const withAudio = !!audio.buffer && $('includeAudio').checked,
    choices = formats(withAudio);
  if (!choices.length || !preview.captureStream) {
    setStatus('このブラウザでは動画の書き出しに対応していません');
    return;
  }
  pause();
  lock(true);
  state.exportCancelled = false;
  const c = document.createElement('canvas'),
    res = +$('res').value,
    fps = +$('fps').value;
  const size = outputSize(state.ratio, res);
  c.width = size.w;
  c.height = size.h;
  const duration = total(),
    parts = [];
  let stream,
    rec,
    dest,
    recError = null;
  try {
    drawFrame(c, at(0));
    stream = c.captureStream(fps);
    if (withAudio) {
      await audioContext().resume();
      dest = audio.ac.createMediaStreamDestination();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    for (const type of choices) {
      try {
        rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: res >= 3840 ? 35000000 : 12000000 });
        break;
      } catch {
        /* 次の形式を試す */
      }
    }
    if (!rec) throw Error('動画エンコーダーを開始できません');
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    const done = new Promise((resolve) => {
      rec.onstop = resolve;
      rec.onerror = (e) => {
        recError = e.error || Error('録画に失敗しました');
        resolve();
      };
    });
    rec.start(250);
    if (withAudio) startAudio(0, dest);
    // 実時間で再生しながら録画する（BGM があれば音の時計に合わせる）
    const start = withAudio ? audio.ac.currentTime : performance.now() / 1000;
    await new Promise((resolve) => {
      const tick = (now) => {
        if (state.exportCancelled || recError) {
          resolve();
          return;
        }
        const t = Math.min(duration, (withAudio ? audio.ac.currentTime : now / 1000) - start);
        drawFrame(c, at(t));
        drawFrame(preview, at(t));
        clock(t);
        $('progress').value = t / duration;
        setStatus(`書き出し中 ${Math.round((t / duration) * 100)}%`);
        if (t >= duration) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    stopAudio();
    if (rec.state !== 'inactive') rec.stop();
    await done;
    if (recError) throw recError;
    if (state.exportCancelled) {
      setStatus('書き出しを中止しました');
    } else {
      const type = rec.mimeType || choices[0],
        ext = type.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(parts, { type });
      if (!blob.size) throw Error('動画が空でした');
      saveFile(blob, `comic-camera.${ext}`);
      setStatus(`書き出し完了：${ext.toUpperCase()} / ${c.width} × ${c.height}`);
    }
  } catch (e) {
    setStatus('書き出しエラー：' + e.message);
  } finally {
    stopAudio();
    if (rec && rec.state !== 'inactive') rec.stop();
    stream?.getTracks().forEach((t) => t.stop());
    lock(false);
  }
}

export function bindExport() {
  $('format').textContent = formatLabel(formats());
  $('cancel').onclick = () => {
    state.exportCancelled = true;
  };
  $('export').onclick = exportVideo;
  // 書き出しの設定はダイアログで開く。閉じても書き出しは続き、進み具合はお知らせに出る
  $('openExport').onclick = () => $('exportDialog').showModal();
  $('closeExport').onclick = () => $('exportDialog').close();
}
