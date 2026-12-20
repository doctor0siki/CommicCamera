// Undo / Redo（編集のスナップショットを最大100件積む）
import { $, setStatus } from './dom.js';
import { state } from './state.js';
import { bpmValue, beatOriginValue, sync, seekTo, pause } from './app.js';

const LIMIT = 100;
const undoStack = [],
  redoStack = [];
let last = null,
  group = null,
  restoring = false,
  loading = false;

function snapshot() {
  const { points, firstStart, selected, images } = state;
  return {
    points: points.map((p) => ({ ...p })),
    firstStart,
    selected,
    images,
    bpm: bpmValue(),
    grid: state.grid,
    ratio: state.ratio,
    quantize: $('quantize').checked,
    beatOrigin: beatOriginValue(),
    beatMode: $('beatMode').checked,
    // 検出した拍の一覧は検出のたびに作り直す（書き換えない）ので、同じ一覧を指したまま持つ
    beatTimes: state.beatTimes,
    beatFirst: state.beatFirst,
  };
}
const signature = (s) =>
  JSON.stringify([s.points, s.firstStart, s.bpm, s.grid, s.ratio, s.quantize, s.beatOrigin, s.beatMode, s.beatFirst]);
const same = (a, b) => a && b && a.images === b.images && a.beatTimes === b.beatTimes && signature(a) === signature(b);

export function historyButtons() {
  const busy = state.exporting || state.imageReplacing || loading;
  $('undo').disabled = busy || !undoStack.length;
  $('redo').disabled = busy || !redoStack.length;
}

/** 履歴を空にして、今の状態を起点にする */
export function historyReset() {
  undoStack.length = redoStack.length = 0;
  group = null;
  last = snapshot();
  historyButtons();
}

/** 前回から変わっていれば、前回の状態を Undo に積む */
export function historyCapture() {
  if (restoring || loading) return;
  const now = snapshot();
  if (last && !same(last, now)) {
    // ドラッグなどの一連の操作は1回分にまとめる
    if (!group || !group.recorded) {
      undoStack.push(last);
      if (undoStack.length > LIMIT) undoStack.shift();
      if (group) group.recorded = true;
    }
    redoStack.length = 0;
  }
  last = now;
  historyButtons();
}

/** 一連の操作（ドラッグ・ホイール・スライダー）の始まり */
export function historyBegin(key) {
  group = { key, recorded: false };
}
export function historyEnd() {
  group = null;
}
export const historyGroupKey = () => group?.key;

/** プロジェクトを読み込んでいるあいだは記録しない */
export function setHistoryLoading(on) {
  loading = on;
  historyButtons();
}

export function historyStep(redo = false) {
  if (state.exporting || state.imageReplacing || loading) return;
  historyEnd();
  historyCapture();
  const from = redo ? redoStack : undoStack,
    to = redo ? undoStack : redoStack;
  if (!from.length) return;
  const target = from.pop();
  to.push(snapshot());
  pause();
  const t = state.current;
  restoring = true;
  try {
    state.points = target.points.map((p) => ({ ...p }));
    state.firstStart = target.firstStart;
    state.selected = target.selected;
    state.images = target.images;
    $('bpm').value = target.bpm;
    state.grid = target.grid;
    state.ratio = target.ratio;
    $('quantize').checked = target.quantize;
    $('beatOrigin').value = target.beatOrigin;
    state.beatTimes = target.beatTimes;
    state.beatFirst = target.beatFirst;
    $('beatMode').checked = target.beatMode;
    sync();
    seekTo(t, false);
    last = snapshot();
  } finally {
    restoring = false;
    historyButtons();
  }
  setStatus(redo ? 'Redo：編集をやり直しました' : 'Undo：編集を元に戻しました');
}
