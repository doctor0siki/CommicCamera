/** id で要素を取る */
export const $ = (id) => document.getElementById(id);

/** 画面のお知らせ欄に出す */
export function setStatus(text) {
  $('status').textContent = text;
}
