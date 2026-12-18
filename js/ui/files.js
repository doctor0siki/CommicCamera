// 画像の差し替え・プロジェクトの保存と読み込み・既定 BGM の自動読込
import { $, setStatus } from '../dom.js';
import { state, audio } from '../state.js';
import { point } from '../core/camera.js';
import { buildProject, parseProject } from '../core/project.js';
import { ready, sync, pause, seekTo, bpmValue } from '../app.js';
import { offset, audioRefresh, clearAudio, loadAudio } from '../audio.js';
import { historyButtons, historyReset, setHistoryLoading } from '../history.js';

/** ファイル（Blob）を dataURL で読む */
export function readAsDataURL(file) {
  return new Promise((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(f.result);
    f.onerror = no;
    f.readAsDataURL(file);
  });
}

/** Blob をファイルとしてダウンロードさせる */
export function saveFile(blob, name) {
  const u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}

/** 画像を読み込み、地点を ps に置き換える（プロジェクト読込用） */
function loadImage(src, ps) {
  pause();
  return new Promise((ok, no) => {
    const a = new Image();
    a.onload = () => {
      state.img = a;
      state.imageData = src;
      state.firstStart = 0;
      state.points = ps || [point(0.5, 0.5, 100)];
      state.selected = state.points.length ? 0 : -1;
      sync();
      ok();
    };
    a.onerror = no;
    a.src = src;
  });
}

const IMAGE_LOCKED = ['openImage', 'replaceImage', 'loadProject', 'export'];

/** 地点・BGM・再生位置を保ったまま画像だけ差し替える */
async function replaceEditingImage(file) {
  if (!file || state.exporting || state.imageReplacing) return;
  state.imageReplacing = true;
  historyButtons();
  for (const id of IMAGE_LOCKED) $(id).disabled = true;
  pause();
  try {
    const src = await readAsDataURL(file),
      a = new Image();
    await new Promise((ok, no) => {
      a.onload = ok;
      a.onerror = no;
      a.src = src;
    });
    if (!a.naturalWidth || !a.naturalHeight) throw Error('invalid image');
    if (state.exporting) return;
    pause();
    const t = state.current,
      oldRatio = ready() ? state.img.naturalWidth / state.img.naturalHeight : 0;
    state.img = a;
    state.imageData = src;
    sync();
    seekTo(t, false);
    const changed = oldRatio && Math.abs(oldRatio / (a.naturalWidth / a.naturalHeight) - 1) > 0.01;
    setStatus(
      `画像を差し替えました：${file.name} ｜ ${state.points.length}地点・BGM・再生位置を保持` +
        (changed ? ' ｜ 縦横比が異なるため構図を確認してください' : ''),
    );
  } catch {
    setStatus('画像を開けませんでした（元の画像・編集内容を保持）');
  } finally {
    state.imageReplacing = false;
    historyButtons();
    for (const id of IMAGE_LOCKED) $(id).disabled = state.exporting;
  }
}

function saveProject() {
  if (!ready()) return;
  const project = buildProject({
    imageData: state.imageData,
    points: state.points,
    firstStart: state.firstStart,
    settings: {
      bpm: bpmValue(),
      beats: +$('beats').value,
      autoBeat: $('autoBeat').checked,
      seekPlay: $('seekPlay').checked,
      metro: $('metro').checked,
      metroVolume: +$('metroVolume').value,
    },
    audio: audio.data
      ? {
          data: audio.data,
          name: audio.name,
          offset: offset(),
          volume: +$('volume').value,
          match: $('audioLength').checked,
          include: $('includeAudio').checked,
        }
      : null,
  });
  saveFile(new Blob([JSON.stringify(project)], { type: 'application/json' }), 'comic-camera-project.json');
}

async function loadProject(file) {
  setHistoryLoading(true);
  try {
    const p = parseProject(JSON.parse(await file.text()));
    await loadImage(p.image, p.points);
    state.firstStart = p.firstStart;
    $('bpm').value = p.bpm;
    $('beats').value = p.beats;
    $('autoBeat').checked = p.autoBeat;
    $('seekPlay').checked = p.seekPlay;
    $('metro').checked = p.metro;
    $('metroVolume').value = p.metroVolume;
    $('metroVolText').textContent = $('metroVolume').value + '%';
    sync();
    clearAudio();
    if (p.audio) {
      await loadAudio(p.audio.data, p.audio.name);
      $('audioOffset').value = Math.min(Math.max(0, p.audio.offset), Math.max(0, audio.buffer.duration - 0.01));
      $('volume').value = p.audio.volume;
      $('audioLength').checked = p.audio.match;
      $('includeAudio').checked = p.audio.include;
      audioRefresh();
    }
    setStatus('プロジェクトを読み込みました');
  } catch {
    setStatus('プロジェクトを開けませんでした');
  }
  setHistoryLoading(false);
  historyReset();
}

/** レスポンスの Content-Disposition からファイル名を取る */
function fileNameOf(res) {
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/**
 * 起動ランチャー・開発用サーバーから開いたときは、/default-bgm の音源を自動で読み込む。
 * ファイル名はサーバーの Content-Disposition から取る
 */
export async function loadDefaultAudio() {
  const msg = $('defaultAudioStatus');
  if (location.protocol === 'file:') {
    msg.textContent = '自動BGMは起動ランチャーから利用できます';
    return;
  }
  if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
  const token = audio.loadToken;
  try {
    msg.textContent = '既定BGMを読込中…';
    const res = await fetch('./default-bgm', { cache: 'no-store' });
    if (!res.ok) throw Error('既定の音源が見つかりません');
    const data = await readAsDataURL(await res.blob());
    if (token !== audio.loadToken || audio.buffer) {
      msg.textContent = '';
      return;
    }
    await loadAudio(data, fileNameOf(res) || '既定のBGM');
    msg.textContent = '既定BGMを自動読込';
  } catch {
    msg.textContent = '自動読込できません：BGMを開くから選択してください';
  }
}

export function bindFiles() {
  $('openImage').onclick = $('replaceImage').onclick = () => {
    if (!state.exporting && !state.imageReplacing) $('imageFile').click();
  };
  $('imageFile').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    await replaceEditingImage(f);
  };
  $('saveProject').onclick = saveProject;
  $('loadProject').onclick = () => $('projectFile').click();
  $('projectFile').onchange = async (e) => {
    if (!e.target.files[0] || state.exporting) return;
    await loadProject(e.target.files[0]);
    e.target.value = '';
  };
}
