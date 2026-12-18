/** id で要素を取る */
export const $ = (id) => document.getElementById(id);

/** 画面のお知らせ欄に出す（出ている警告は消す） */
export function setStatus(text) {
  $('status').textContent = text;
  hideAlert();
}

/** 受け付けられない操作の警告を出す */
export function showAlert(text) {
  $('status').textContent = '';
  $('alert').textContent = text;
  $('alert').hidden = false;
}

export function hideAlert() {
  $('alert').hidden = true;
  $('alert').textContent = '';
}
