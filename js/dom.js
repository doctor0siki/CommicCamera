/** id で要素を取る */
export const $ = (id) => document.getElementById(id);

/** お知らせを出しておく時間（ミリ秒） */
const STATUS_MS = 3500;
let statusTimer = 0;

/** 画面下のお知らせ（トースト）に出す。数秒で消える。出ている警告は消す */
export function setStatus(text) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('show', !!text);
  clearTimeout(statusTimer);
  if (text) statusTimer = setTimeout(() => el.classList.remove('show'), STATUS_MS);
  hideAlert();
}

/** 受け付けられない操作の警告を出す（次の操作まで残す） */
export function showAlert(text) {
  clearTimeout(statusTimer);
  $('status').textContent = '';
  $('status').classList.remove('show');
  $('alert').textContent = text;
  $('alert').hidden = false;
}

export function hideAlert() {
  $('alert').hidden = true;
  $('alert').textContent = '';
}

/**
 * 削除などの取り消しにくい操作の前に確かめる。「OK」を押したときだけ true で解決する（Esc・キャンセルは false）。
 * 初めの選択はキャンセル（Enter の押しまちがいで消さない）
 */
export function confirmAction(text, ok = '削除する', undoable = true) {
  const d = $('confirmDialog');
  if (d.open) return Promise.resolve(false);
  $('confirmText').textContent = text;
  $('confirmOk').textContent = ok;
  $('confirmNote').textContent = undoable
    ? 'Undo（⌘Z / Ctrl+Z）で戻せます。'
    : '元に戻せません（BGM は開き直してください）。';
  d.returnValue = '';
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.showModal();
    $('confirmCancel').focus();
  });
}
