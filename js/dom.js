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
