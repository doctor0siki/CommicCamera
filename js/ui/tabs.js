// 右の設定パネルのタブ（地点 / BGM）。矢印キーでも切り替えられる
import { $ } from '../dom.js';

const TABS = ['tabPoint', 'tabAudio'];

function selectTab(id, focus) {
  for (const t of TABS) {
    const on = t === id,
      tab = $(t);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) $(id).focus();
}

export function bindTabs() {
  for (const t of TABS) {
    $(t).onclick = () => selectTab(t, false);
    $(t).onkeydown = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = TABS.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1);
      selectTab(TABS[(i + TABS.length) % TABS.length], true);
    };
  }
}
