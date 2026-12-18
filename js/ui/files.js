// 画像の差し替え・プロジェクトの保存と読み込み・既定 BGM の自動読込
import { $, setStatus, confirmAction } from '../dom.js';
import { state, audio } from '../state.js';
import { point } from '../core/camera.js';
import { buildProject, parseProject } from '../core/project.js';
import { ready, sheet, sync, pause, seekTo, bpmValue } from '../app.js';
import { remapPoints } from '../core/sheet.js';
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

/** dataURL の画像を読み込む（壊れていれば例外） */
function decodeImage(src) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth && img.naturalHeight ? ok(img) : no(Error('invalid image')));
    img.onerror = no;
    img.src = src;
  });
}

/** 画像の一覧を読み込み、地点を ps に置き換える（プロジェクト読込用） */
async function loadImages(list, names, ps) {
  pause();
  const images = await Promise.all(
    list.map(async (data, i) => ({ img: await decodeImage(data), data, name: names[i] })),
  );
  state.images = images;
  state.firstStart = 0;
  state.points = ps || [point(0.5, 0.5, 100)];
  state.selected = state.points.length ? 0 : -1;
  sync();
}

const IMAGE_LOCKED = ['openImage', 'mapEmpty', 'addImage', 'loadProject', 'export'];

/**
 * 画像の一覧を images に置き換える。map[i] は元の i 枚目が新しく何枚目になるか（-1 = 外した）。
 * 地点は同じ絵の同じ所に残るよう付け替える。BGM・再生位置はそのまま
 */
function setImages(images, map) {
  const before = ready() ? sheet() : null,
    t = state.current;
  pause();
  state.images = images;
  if (before) state.points = remapPoints(state.points, before, sheet(), map);
  sync();
  seekTo(t, false);
}

/** ファイルを画像として読み、fn（画像を受け取って一覧を置き換える）に渡す。読み込み中は画像の操作を止める */
async function withImageFile(file, fn) {
  if (!file || state.exporting || state.imageReplacing) return;
  state.imageReplacing = true;
  historyButtons();
  for (const id of IMAGE_LOCKED) $(id).disabled = true;
  pause();
  try {
    const data = await readAsDataURL(file),
      img = await decodeImage(data);
    if (state.exporting) return;
    fn({ img, data, name: file.name });
  } catch {
    setStatus('画像を開けませんでした（元の画像・編集内容を保持）');
  } finally {
    state.imageReplacing = false;
    historyButtons();
    for (const id of IMAGE_LOCKED) $(id).disabled = state.exporting;
    renderSheetList(true);
  }
}

/** i 枚目を差し替える（画像が無ければ1枚目として開く）。地点・BGM・再生位置は保つ */
function replaceImage(i, file) {
  return withImageFile(file, (item) => {
    if (!state.images.length) {
      setImages([item], []);
      setStatus(`画像を開きました：${file.name}`);
      return;
    }
    const old = state.images[i].img,
      changed =
        Math.abs(old.naturalWidth / old.naturalHeight / (item.img.naturalWidth / item.img.naturalHeight) - 1) > 0.01;
    setImages(
      state.images.map((x, k) => (k === i ? item : x)),
      state.images.map((_, k) => k),
    );
    setStatus(
      `${state.images.length > 1 ? `画像 ${i + 1} を` : '画像を'}差し替えました：${file.name} ｜ ${state.points.length}地点・BGM・再生位置を保持` +
        (changed ? ' ｜ 縦横比が異なるため構図を確認してください' : ''),
    );
  });
}

/** いちばん右に画像を足す */
function addImage(file) {
  return withImageFile(file, (item) => {
    setImages(
      [...state.images, item],
      state.images.map((_, k) => k),
    );
    setStatus(`画像 ${state.images.length} を右に足しました：${file.name}`);
  });
}

/** i 枚目を外す（1枚だけのときは外せない） */
function removeImage(i) {
  if (state.exporting || state.imageReplacing || state.images.length < 2) return;
  const name = state.images[i].name;
  setImages(
    state.images.filter((_, k) => k !== i),
    state.images.map((_, k) => (k < i ? k : k === i ? -1 : k - 1)),
  );
  setStatus(`画像 ${i + 1}（${name}）を外しました ｜ その上の地点はとなりの絵の端へ寄せました`);
}

let sheetListFor = null;
/** つないだ画像の一覧（差し替え・外すボタンつき）を描き直す */
export function renderSheetList(force = false) {
  const busy = state.exporting || state.imageReplacing,
    key = [state.images, busy];
  if (!force && sheetListFor && sheetListFor[0] === key[0] && sheetListFor[1] === key[1]) return;
  sheetListFor = key;
  const list = $('sheetList'),
    n = state.images.length;
  list.replaceChildren(
    ...state.images.map(({ name }, i) => {
      const li = document.createElement('li'),
        num = document.createElement('span'),
        label = document.createElement('span');
      num.className = 'sheet-num';
      num.textContent = i + 1;
      label.className = 'sheet-name';
      label.textContent = name;
      label.title = name;
      const button = (text, aria, onclick, disabled) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sheet-btn';
        b.textContent = text;
        b.setAttribute('aria-label', aria);
        b.title = aria;
        b.disabled = busy || disabled;
        b.onclick = onclick;
        return b;
      };
      li.append(
        num,
        label,
        button('差し替え', `画像 ${i + 1} を差し替え`, () => {
          $('replaceImageFile').dataset.index = i;
          $('replaceImageFile').click();
        }),
        button(
          '外す',
          `画像 ${i + 1} を外す`,
          async () => {
            if (await confirmAction(`画像 ${i + 1}（${name}）を外します`, '外す')) removeImage(i);
          },
          n < 2,
        ),
      );
      return li;
    }),
  );
  list.hidden = !n;
}

function saveProject() {
  if (!ready()) return;
  const project = buildProject({
    images: state.images.map((x) => x.data),
    imageNames: state.images.map((x) => x.name),
    points: state.points,
    firstStart: state.firstStart,
    settings: {
      bpm: bpmValue(),
      beats: state.grid,
      quantize: $('quantize').checked,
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
    await loadImages(p.images, p.imageNames, p.points);
    state.firstStart = p.firstStart;
    $('bpm').value = p.bpm;
    state.grid = p.beats;
    $('quantize').checked = p.quantize;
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
  $('openImage').onclick = $('mapEmpty').onclick = () => {
    if (!state.exporting && !state.imageReplacing) $('imageFile').click();
  };
  $('imageFile').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    await replaceImage(0, f);
  };
  $('addImage').onclick = () => {
    if (!state.exporting && !state.imageReplacing) $('addImageFile').click();
  };
  $('addImageFile').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    await addImage(f);
  };
  $('replaceImageFile').onchange = async (e) => {
    const f = e.target.files[0],
      i = +e.target.dataset.index || 0;
    e.target.value = '';
    await replaceImage(Math.min(i, Math.max(0, state.images.length - 1)), f);
  };
  $('saveProject').onclick = saveProject;
  $('loadProject').onclick = () => $('projectFile').click();
  $('projectFile').onchange = async (e) => {
    if (!e.target.files[0] || state.exporting) return;
    await loadProject(e.target.files[0]);
    e.target.value = '';
  };
}
