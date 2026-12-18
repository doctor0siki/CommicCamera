// キーボード操作：⌘Z / Ctrl+Z で Undo、⌘Y・⌘⇧Z で Redo、Space で再生・一時停止
import { state } from '../state.js';
import { play } from '../app.js';
import { historyStep } from '../history.js';

export function bindShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing || state.exporting) return;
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
    if (e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    e.preventDefault();
    if (!e.repeat) play();
  });
}
