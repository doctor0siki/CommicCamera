// 地図（カメラ経路）の操作：クリックで地点追加・ドラッグで移動・ホイールで拡大率
import { $ } from '../dom.js';
import { state } from '../state.js';
import { clamp } from '../core/util.js';
import { point } from '../core/camera.js';
import { snapNew } from '../core/timing.js';
import { ready, cameraOf, sync, pause, select, update, beatInterval } from '../app.js';
import { map, mapRect } from '../render.js';
import { historyBegin, historyEnd, historyGroupKey } from '../history.js';

/** マウスの位置を画像内の比率（0〜1）にする */
function coords(e) {
  const b = map.getBoundingClientRect(),
    r = mapRect();
  return {
    x: clamp((((e.clientX - b.left) * map.width) / b.width - r.x) / r.w, 0, 1),
    y: clamp((((e.clientY - b.top) * map.height) / b.height - r.y) / r.h, 0, 1),
  };
}

export function bindMap() {
  map.onpointerdown = (e) => {
    if (!ready() || state.exporting) return;
    historyBegin('map');
    const { points } = state;
    const q = coords(e),
      r = mapRect();
    // 近くの地点（画面上で 16px 以内）をつかむ。番号の丸と同じく表示の大きさで測る
    let hit = -1,
      dist = 16 * (map.width / (map.clientWidth || map.width));
    points.forEach((p, i) => {
      const a = cameraOf(p),
        d = Math.hypot((a.x - q.x) * r.w, (a.y - q.y) * r.h);
      if (d < dist) {
        dist = d;
        hit = i;
      }
    });
    if (hit >= 0) {
      select(hit);
      state.drag = hit;
    } else if (state.mode === 'move' && state.selected >= 0) {
      points[state.selected].x = q.x;
      points[state.selected].y = q.y;
      state.drag = state.selected;
      sync();
    } else {
      // 新しい地点は、選んでいる地点と同じ拡大率（無ければ 350%）
      const z = points[state.selected]?.z || 350;
      if (!points.length) state.firstStart = state.current;
      points.push(point(q.x, q.y, z));
      // クオンタイズが ON なら、いちばん近い格子に吸い付ける
      if ($('quantize').checked) state.firstStart = snapNew(points, state.firstStart, beatInterval());
      select(points.length - 1);
      state.drag = state.selected;
    }
    map.setPointerCapture(e.pointerId);
  };
  map.onpointermove = (e) => {
    if (state.drag < 0 || state.exporting) return;
    const q = coords(e);
    state.points[state.drag].x = q.x;
    state.points[state.drag].y = q.y;
    sync();
  };
  map.onpointerup =
    map.onpointercancel =
    map.onlostpointercapture =
      () => {
        state.drag = -1;
        historyEnd();
      };

  // ホイールの連続操作は1回の編集として記録する
  document.addEventListener(
    'pointerdown',
    () => {
      if (historyGroupKey() === 'wheel') historyEnd();
    },
    true,
  );
  let wheelTimer;
  map.addEventListener(
    'wheel',
    (e) => {
      if (state.selected < 0 || state.exporting) return;
      e.preventDefault();
      if (historyGroupKey() !== 'wheel') historyBegin('wheel');
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        if (historyGroupKey() === 'wheel') historyEnd();
      }, 300);
      update('z', clamp(state.points[state.selected].z + (e.deltaY < 0 ? 25 : -25), 100, 1000));
    },
    { passive: false },
  );
  window.addEventListener('pointerup', () => {
    const key = historyGroupKey();
    if (key && key !== 'wheel') historyEnd();
  });
  window.addEventListener('pointercancel', historyEnd);

  for (const k of ['add', 'move'])
    $(k + 'Mode').onclick = () => {
      state.mode = k;
      $('addMode').classList.toggle('active', k === 'add');
      $('moveMode').classList.toggle('active', k === 'move');
    };
  $('clear').onclick = () => {
    if (state.exporting) return;
    pause();
    state.points = [];
    state.firstStart = 0;
    state.selected = -1;
    sync();
  };
}
