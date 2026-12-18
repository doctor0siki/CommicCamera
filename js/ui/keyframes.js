// キーフレーム一覧と地点設定（右のパネル）
import { $, setStatus } from '../dom.js';
import { state } from '../state.js';
import { clamp, val } from '../core/util.js';
import { easeNames } from '../core/camera.js';
import { cameraOf, startTimeOf, sync, pause, select, update } from '../app.js';
import { historyBegin, historyEnd } from '../history.js';

/** 一覧を描き直す */
export function renderTable() {
  const { points, selected, exporting } = state;
  let t = state.firstStart;
  $('points').replaceChildren();
  points.forEach((p, i) => {
    const a = cameraOf(p),
      tr = document.createElement('tr');
    if (i === selected) tr.className = 'selected';
    const cells = [
      String(i + 1),
      t.toFixed(2) + ' s',
      `${Math.round(a.x * 100)}% / ${Math.round(a.y * 100)}%`,
      `${p.z}%`,
      `${p.r}°`,
      p.hold.toFixed(2) + ' s',
      i === points.length - 1 ? '—' : p.travel.toFixed(2) + ' s',
      [
        easeNames[p.ease],
        p.curve ? `弧 ${p.curve}` : '',
        p.zoomEase && p.zoomEase !== 'same' ? `Z:${easeNames[p.zoomEase]}` : '',
        p.rotationEase && p.rotationEase !== 'same' ? `R:${easeNames[p.rotationEase]}` : '',
      ]
        .filter(Boolean)
        .join(' / '),
    ];
    cells.forEach((s, j) => {
      const td = document.createElement('td');
      td.textContent = s;
      if (j === 1) {
        td.className = 'start-editable';
        td.title = 'ダブルクリックで開始時刻を編集';
        td.onclick = (e) => e.stopPropagation();
        td.ondblclick = (e) => {
          e.stopPropagation();
          editStart(td, i);
        };
        td.tabIndex = 0;
        td.onkeydown = (e) => {
          if (e.target === td && e.key === 'Enter') {
            e.preventDefault();
            editStart(td, i);
          }
        };
      }
      tr.append(td);
    });
    const action = document.createElement('td'),
      del = document.createElement('button');
    del.type = 'button';
    del.className = 'row-delete';
    del.textContent = '削除';
    del.title = `地点 ${i + 1} を削除`;
    del.setAttribute('aria-label', del.title);
    del.disabled = exporting;
    del.onclick = (e) => {
      e.stopPropagation();
      deletePoint(i);
    };
    action.append(del);
    tr.append(action);
    tr.onclick = () => {
      if (!state.exporting) select(i);
    };
    $('points').append(tr);
    t += p.hold + p.travel;
  });
}

/**
 * 地点 i の開始時刻を t にする。前の地点の移動時間で調整するので、後ろの地点も同じだけずれる。
 * 範囲外ならお知らせを出して false を返す
 */
export function changeStart(i, t) {
  const { points } = state;
  if (state.exporting || i < 0 || i >= points.length) return false;
  if (i === 0) {
    if (!Number.isFinite(t) || t < 0 || t > 3600) {
      setStatus('開始時刻は0〜3600秒で指定してください');
      return false;
    }
    pause();
    state.firstStart = t;
    state.selected = 0;
    sync();
    setStatus(`地点 1 の開始時刻を ${t.toFixed(2)} 秒に変更しました`);
    return true;
  }
  const prev = points[i - 1],
    min = startTimeOf(i - 1) + prev.hold,
    travel = t - min;
  if (!Number.isFinite(t) || travel < -0.000001 || travel > 3600.000001) {
    setStatus(
      `開始時刻は ${min.toFixed(2)} ～ ${(min + 3600).toFixed(2)} 秒の範囲で指定してください（前の地点の停止時間を変更すると調整できます）`,
    );
    return false;
  }
  pause();
  prev.travel = Math.max(0, Math.min(3600, travel));
  state.selected = i;
  sync();
  setStatus(`地点 ${i + 1} の開始時刻を ${startTimeOf(i).toFixed(2)} 秒に変更しました`);
  return true;
}

/** 一覧のセルを入力欄に変えて、開始時刻を編集する（Enter で確定・Esc で取消） */
function editStart(td, i) {
  if (state.exporting || i < 0 || td.querySelector('input')) return;
  pause();
  const original = startTimeOf(i),
    input = document.createElement('input');
  input.type = 'number';
  input.step = '0.01';
  input.min = '0';
  input.value = original.toFixed(2);
  input.setAttribute('aria-label', `地点 ${i + 1} の開始時刻（秒）`);
  td.replaceChildren(input);
  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    td.textContent = original.toFixed(2) + ' s';
    if (!commit) return;
    if (v === '') {
      setStatus('開始時刻を入力してください');
      return;
    }
    changeStart(i, Number(v));
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(e.key === 'Enter');
    }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
  input.focus();
  input.select();
}

/** 地点 i を消す。他の地点の開始時刻は保つ */
export function deletePoint(i) {
  const { points } = state;
  if (state.exporting || i < 0 || i >= points.length) return;
  pause();
  const oldSelected = state.selected,
    nextStart = i < points.length - 1 ? startTimeOf(i + 1) : null;
  if (i === 0 && nextStart !== null) state.firstStart = nextStart;
  else if (i > 0 && nextStart !== null) {
    const prev = points[i - 1];
    prev.travel = nextStart - startTimeOf(i - 1) - prev.hold;
  }
  points.splice(i, 1);
  if (!points.length) state.firstStart = 0;
  state.selected = oldSelected === i ? Math.min(i, points.length - 1) : oldSelected > i ? oldSelected - 1 : oldSelected;
  sync();
  setStatus(`地点 ${i + 1} を削除しました（他の地点の時刻を保持）`);
}

export function bindKeyframes() {
  // スライダーを動かしているあいだは1回の編集として記録する
  for (const id of ['zoom', 'rotation', 'curve']) {
    $(id).addEventListener('pointerdown', () => historyBegin(id));
    $(id).addEventListener('change', historyEnd);
  }
  for (const [id, key, min, max] of [
    ['zoom', 'z', 100, 1000],
    ['zoomN', 'z', 100, 1000],
    ['rotation', 'r', -30, 30],
    ['rotationN', 'r', -30, 30],
    ['hold', 'hold', 0, 120],
    ['travel', 'travel', 0, 3600],
  ])
    $(id).addEventListener(id === 'zoom' || id === 'rotation' ? 'input' : 'change', (e) =>
      update(key, clamp(val(e.target.value, state.points[state.selected]?.[key]), min, max)),
    );
  $('ease').onchange = (e) => update('ease', e.target.value);
  for (const id of ['zoomEase', 'rotationEase']) {
    const el = $(id);
    el.innerHTML = '<option value="same">移動と同じ</option>' + $('ease').innerHTML;
    el.onchange = (e) => update(id, e.target.value);
  }
  $('curve').oninput = (e) => update('curve', clamp(val(e.target.value), -100, 100));
  $('curveN').onchange = (e) => update('curve', clamp(val(e.target.value), -100, 100));

  $('remove').onclick = () => deletePoint(state.selected);
  $('duplicate').onclick = () => {
    if (state.selected < 0) return;
    state.points.splice(state.selected + 1, 0, { ...state.points[state.selected] });
    select(state.selected + 1);
  };
  for (const [id, dir] of [
    ['up', -1],
    ['down', 1],
  ])
    $(id).onclick = () => {
      const { points, selected } = state;
      const j = selected + dir;
      if (j < 0 || j >= points.length) return;
      [points[selected], points[j]] = [points[j], points[selected]];
      select(j);
    };
  $('fit').onclick = () => {
    if (state.selected < 0) return;
    Object.assign(state.points[state.selected], { x: 0.5, y: 0.5, z: 100, r: 0 });
    sync();
  };
}
