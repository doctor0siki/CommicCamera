// キーボード操作：⌘Z / Ctrl+Z で Undo、⌘Y・⌘⇧Z で Redo、Space で再生・一時停止（地図の上では押しながらドラッグで表示の移動）
import { $ } from '../dom.js';
import { state } from '../state.js';
import { play } from '../app.js';
import { historyStep } from '../history.js';

/** 確認・書き出しの画面が開いているあいだは、キー操作を画面に任せる */
const dialogOpen = () => !!document.querySelector('dialog[open]');

export function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing || state.exporting || dialogOpen()) return;
    // 文字を入力する欄の中では、ブラウザの Undo に任せる
    if (e.target.closest('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable=true]')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') {
      e.preventDefault();
      if (!e.repeat) historyStep(k === 'y' || e.shiftKey);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || state.exporting || e.isComposing)
      return;
    if (dialogOpen() || e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    e.preventDefault();
    if (e.repeat) return;
    // 地図の上では、押しているあいだは表示の移動。動かさずに離したら再生・一時停止
    if (state.mapHover) {
      state.spaceHeld = true;
      state.spacePanned = false;
      $('map').classList.add('panning');
      return;
    }
    play();
  });
  document.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || !state.spaceHeld) return;
    state.spaceHeld = false;
    $('map').classList.remove('panning');
    if (!state.spacePanned && !state.exporting) play();
  });
  window.addEventListener('blur', () => {
    state.spaceHeld = false;
    $('map').classList.remove('panning');
  });
}
