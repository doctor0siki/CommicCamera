// キーフレーム一覧と地点設定（右のパネル）
import { $, setStatus, showAlert, confirmAction } from '../dom.js';
import { state } from '../state.js';
import { clamp, val } from '../core/util.js';
import { easeNames, MAX_ZOOM, MAX_ROTATE } from '../core/camera.js';
import { moveStart, setHold, setTravel, duplicateAfter, swapShots, moveShot } from '../core/timing.js';
import { cameraOf, startTimeOf, sync, pause, select, update } from '../app.js';
import { historyBegin, historyEnd } from '../history.js';

/** 一覧の列ごとに、ダブルクリックで直せる項目 */
const EDITABLE = { 1: 'start', 2: 'xy', 3: 'z', 4: 'r', 5: 'hold', 6: 'travel', 7: 'ease' };

let lastTable = '';

/**
 * 再生中、時刻 t に映っている地点（開始時刻が t 以前でいちばん後ろの地点）の行をオレンジにする。
 * t が null なら消す。今の行は一覧のいちばん上に来るようにスクロールする
 */
export function markPlayingRow(t) {
  const rows = [...$('points').children];
  let now = -1;
  if (t !== null) for (let i = 0; i < state.points.length && startTimeOf(i) <= t + 1e-6; i++) now = i;
  rows.forEach((tr, i) => {
    const on = i === now;
    if (tr.classList.contains('now') === on) return;
    tr.classList.toggle('now', on);
    if (!on) return;
    // 色の帯を動かすのではなく、今の行が一覧のいちばん上（見出しのすぐ下）に来るようにスクロールする
    const wrap = tr.closest('.tablewrap'),
      head = wrap?.querySelector('thead')?.offsetHeight || 0;
    if (wrap) wrap.scrollTop = tr.offsetTop - head;
  });
}

/** 一覧を描き直す */
export function renderTable() {
  const { points, selected, exporting } = state;
  // 中身が変わっていなければ作り直さず、選んだ行の印だけ付け替える（ダブルクリックの途中で行が消えないように）
  const sig = JSON.stringify([points, state.firstStart, exporting]);
  if (sig === lastTable && $('points').children.length === points.length) {
    [...$('points').children].forEach((tr, i) => tr.classList.toggle('selected', i === selected));
    return;
  }
  lastTable = sig;
  let t = state.firstStart;
  $('points').replaceChildren();
  points.forEach((p, i) => {
    const a = cameraOf(p),
      tr = document.createElement('tr');
    tr.dataset.index = i;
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
      if (j === 0) {
        td.className = 'drag-handle';
        td.title = 'ドラッグで並べ替え（時刻はそのまま）';
        td.prepend(gripIcon());
        td.onpointerdown = (e) => rowDragStart(e, td, i);
      }
      // ダブルクリック（または選んで Enter）で直せる列。ダブルクリックは一覧全体で受ける（bindKeyframes）
      const kind = EDITABLE[j];
      if (kind && !(kind === 'travel' && i === points.length - 1)) {
        td.className = 'cell-editable';
        td.dataset.edit = kind;
        td.title = 'ダブルクリックで編集（Enter で確定・Esc で取消）';
        td.tabIndex = 0;
        td.onkeydown = (e) => {
          if (e.target === td && e.key === 'Enter') {
            e.preventDefault();
            editCell(td, i, kind);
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
      askDeletePoint(i);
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

/** つまみのアイコン（HTML の SVG スプライトを使う） */
function gripIcon() {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#i-grip');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

/**
 * 一覧の行をつまんで並べ替える。離した行の位置へカメラの中身を移す（時刻は位置に残る）
 */
function rowDragStart(e, handle, from) {
  if (state.exporting || e.button !== 0) return;
  e.preventDefault();
  const trs = [...$('points').children];
  let to = from;
  const mark = () =>
    trs.forEach((tr, k) => {
      tr.classList.toggle('dragging', k === from);
      tr.classList.toggle('drop-before', k === to && to < from);
      tr.classList.toggle('drop-after', k === to && to > from);
    });
  handle.setPointerCapture(e.pointerId);
  mark();
  handle.onpointermove = (ev) => {
    // ポインターの高さにある行。一覧の上や下にはみ出したら端の行
    const k = trs.findIndex((tr) => ev.clientY < tr.getBoundingClientRect().bottom);
    to = k < 0 ? trs.length - 1 : k;
    mark();
  };
  const end = (commit) => {
    handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
    if (!commit || to === from) {
      to = -1;
      mark();
      trs.forEach((tr) => tr.classList.remove('dragging'));
      return;
    }
    pause();
    moveShot(state.points, from, to);
    state.selected = to;
    sync();
    setStatus(`地点 ${from + 1} を ${to + 1} 番目へ移しました（時刻は保持）`);
  };
  handle.onpointerup = () => end(true);
  handle.onpointercancel = () => end(false);
}

/**
 * 地点 i の開始時刻を t にする。前後の地点の開始時刻は動かさない。
 * 前の地点の停止時間に食い込む・次の地点を追い越すときは、警告を出して false を返す
 */
function changeStart(i, t) {
  const { points } = state;
  if (state.exporting || i < 0 || i >= points.length) return false;
  const r = moveStart(points, state.firstStart, i, t);
  if (!r.ok || t > 3600) {
    const max = Math.min(r.max, 3600);
    showAlert(
      `地点 ${i + 1} の開始時刻は ${r.min.toFixed(2)} ～ ${max.toFixed(2)} 秒の範囲で指定してください（前後の地点を追い越せません）`,
    );
    return false;
  }
  pause();
  state.firstStart = r.firstStart;
  state.selected = i;
  sync();
  setStatus(`地点 ${i + 1} の開始時刻を ${startTimeOf(i).toFixed(2)} 秒に変更しました`);
  return true;
}

/** 地点 i（既定は選んでいる地点）の停止時間・移動時間を変える。次の地点の開始時刻は動かさない */
function changeTiming(key, value, i = state.selected) {
  if (i < 0 || state.exporting) return;
  pause();
  const r = (key === 'hold' ? setHold : setTravel)(state.points, i, value);
  sync();
  if (!r.ok) {
    const label = key === 'hold' ? '停止時間' : '移動時間';
    showAlert(`地点 ${i + 1} の${label}は ${r.max.toFixed(2)} 秒以下で指定してください（次の地点を追い越せません）`);
  }
}

/** 一覧の項目ごとの入力欄（ラベル・値・範囲）と、確定したときの処理 */
function cellSpec(i, kind) {
  const p = state.points[i],
    n = `地点 ${i + 1} の`;
  const set = (fn) => () => {
    state.selected = i;
    fn();
    sync();
  };
  switch (kind) {
    case 'start':
      return {
        fields: [{ label: `${n}開始時刻（秒）`, value: startTimeOf(i).toFixed(2), step: 0.01, min: 0 }],
        commit: ([t]) => changeStart(i, t),
      };
    case 'xy':
      return {
        fields: [
          { label: `${n} X（%）`, value: Math.round(p.x * 100), step: 1, min: 0, max: 100 },
          { label: `${n} Y（%）`, value: Math.round(p.y * 100), step: 1, min: 0, max: 100 },
        ],
        commit: ([x, y]) =>
          set(() => {
            p.x = clamp(x / 100, 0, 1);
            p.y = clamp(y / 100, 0, 1);
          })(),
      };
    case 'z':
      return {
        fields: [{ label: `${n}拡大率（%）`, value: p.z, step: 5, min: 100, max: MAX_ZOOM }],
        commit: ([z]) => set(() => (p.z = clamp(z, 100, MAX_ZOOM)))(),
      };
    case 'r':
      return {
        fields: [{ label: `${n}回転（°）`, value: p.r, step: 1, min: -MAX_ROTATE, max: MAX_ROTATE }],
        commit: ([r]) => set(() => (p.r = clamp(r, -MAX_ROTATE, MAX_ROTATE)))(),
      };
    case 'hold':
      return {
        fields: [{ label: `${n}停止時間（秒）`, value: +p.hold.toFixed(3), step: 0.1, min: 0, max: 120 }],
        commit: ([v]) => {
          state.selected = i;
          changeTiming('hold', clamp(v, 0, 120), i);
        },
      };
    case 'travel':
      return {
        fields: [{ label: `${n}移動時間（秒）`, value: +p.travel.toFixed(3), step: 0.1, min: 0, max: 3600 }],
        commit: ([v]) => {
          state.selected = i;
          changeTiming('travel', clamp(v, 0, 3600), i);
        },
      };
  }
}

/** 一覧のセルを入力欄に変えて直す（Enter で確定・Esc で取消。欄の外へ出たら確定） */
function editCell(td, i, kind) {
  if (state.exporting || i < 0 || i >= state.points.length || td.querySelector('input,select')) return;
  pause();
  const before = [...td.childNodes];
  let done = false;
  const finish = (commit, values) => {
    if (done) return;
    done = true;
    td.replaceChildren(...before);
    if (commit) values();
  };
  const guard = (el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('dblclick', (e) => e.stopPropagation());
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
  };

  // 緩急は選ぶだけ（選んだら確定）
  if (kind === 'ease') {
    const sel = document.createElement('select');
    for (const [value, name] of Object.entries(easeNames)) sel.add(new Option(name, value));
    sel.value = state.points[i].ease;
    sel.setAttribute('aria-label', `地点 ${i + 1} の緩急`);
    guard(sel);
    sel.addEventListener('change', () =>
      finish(true, () => {
        state.selected = i;
        state.points[i].ease = sel.value;
        sync();
      }),
    );
    sel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    });
    sel.addEventListener('blur', () => finish(false));
    td.replaceChildren(sel);
    sel.focus();
    return;
  }

  const spec = cellSpec(i, kind),
    inputs = spec.fields.map((f) => {
      const input = document.createElement('input');
      input.type = 'number';
      input.step = String(f.step);
      if (f.min !== undefined) input.min = String(f.min);
      if (f.max !== undefined) input.max = String(f.max);
      input.value = String(f.value);
      input.setAttribute('aria-label', f.label);
      guard(input);
      return input;
    });
  const commit = () => {
    const values = inputs.map((x) => x.value.trim());
    if (values.some((v) => v === '' || !Number.isFinite(Number(v)))) {
      setStatus('数値を入力してください');
      return;
    }
    spec.commit(values.map(Number));
  };
  for (const input of inputs) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(e.key === 'Enter', commit);
      }
    });
    // X と Y のあいだを移るときは確定しない
    input.addEventListener('blur', (e) => {
      if (!inputs.includes(e.relatedTarget)) finish(true, commit);
    });
  }
  td.replaceChildren(...inputs.flatMap((x, k) => (k ? [document.createTextNode(' / '), x] : [x])));
  inputs[0].focus();
  inputs[0].select();
}

/** 確かめてから地点 i を消す */
async function askDeletePoint(i) {
  if (state.exporting || i < 0 || i >= state.points.length) return;
  pause();
  if (await confirmAction(`地点 ${i + 1} を削除します`)) deletePoint(i);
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
  // 一覧のダブルクリックは tbody で受ける（1回目のクリックで行を選ぶと一覧が描き直されるため）
  $('points').addEventListener('dblclick', (e) => {
    const td = e.target.closest('td[data-edit]'),
      tr = td?.closest('tr');
    if (td && tr) editCell(td, +tr.dataset.index, td.dataset.edit);
  });
  // スライダーを動かしているあいだは1回の編集として記録する
  for (const id of ['zoom', 'rotation', 'curve']) {
    $(id).addEventListener('pointerdown', () => historyBegin(id));
    $(id).addEventListener('change', historyEnd);
  }
  for (const [id, key, min, max] of [
    ['zoom', 'z', 100, MAX_ZOOM],
    ['zoomN', 'z', 100, MAX_ZOOM],
    ['rotation', 'r', -MAX_ROTATE, MAX_ROTATE],
    ['rotationN', 'r', -MAX_ROTATE, MAX_ROTATE],
  ]) {
    // 欄とつまみの上限も同じ値にする（上限は core/camera.js の1か所で決める）
    $(id).min = min;
    $(id).max = max;
    $(id).addEventListener(id === 'zoom' || id === 'rotation' ? 'input' : 'change', (e) =>
      update(key, clamp(val(e.target.value, state.points[state.selected]?.[key]), min, max)),
    );
  }
  for (const [id, min, max] of [
    ['hold', 0, 120],
    ['travel', 0, 3600],
  ])
    $(id).addEventListener('change', (e) =>
      changeTiming(id, clamp(val(e.target.value, state.points[state.selected]?.[id]), min, max)),
    );
  $('ease').onchange = (e) => update('ease', e.target.value);
  for (const id of ['zoomEase', 'rotationEase']) {
    const el = $(id);
    el.innerHTML = '<option value="same">移動と同じ</option>' + $('ease').innerHTML;
    el.onchange = (e) => update(id, e.target.value);
  }
  $('curve').oninput = (e) => update('curve', clamp(val(e.target.value), -100, 100));
  $('curveN').onchange = (e) => update('curve', clamp(val(e.target.value), -100, 100));

  $('remove').onclick = () => askDeletePoint(state.selected);
  $('duplicate').onclick = () => {
    if (state.selected < 0) return;
    duplicateAfter(state.points, state.selected);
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
      swapShots(points, selected, j);
      select(j);
    };
  $('fit').onclick = () => {
    if (state.selected < 0) return;
    Object.assign(state.points[state.selected], { x: 0.5, y: 0.5, z: 100, r: 0 });
    sync();
  };
}
