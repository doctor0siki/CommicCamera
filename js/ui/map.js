// 地図（カメラ経路）の操作：クリックで地点追加・ドラッグで移動・つまみで回転・ホイールで拡大率、
// ⌘/Ctrl＋ホイールやボタンで表示の拡大、Space＋ドラッグ・ホイールボタンのドラッグで表示の移動
import { $, setStatus, confirmAction } from '../dom.js';
import { state } from '../state.js';
import { clamp } from '../core/util.js';
import { point, MAX_ZOOM, MAX_ROTATE } from '../core/camera.js';
import { insertAt } from '../core/timing.js';
import { ready, cameraOf, sync, pause, select, update, gridList, seekTo, startTimeOf } from '../app.js';
import { map, mapRect, mapScale, mapDraw, rotateHandle } from '../render.js';
import { historyBegin, historyEnd, historyGroupKey } from '../history.js';

/** 表示の拡大率の範囲と、ボタンで切り替える段階 */
const VIEW_MIN = 0.5,
  VIEW_MAX = 8,
  VIEW_STEPS = [0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
/** Shift を押して回したときの刻み（°） */
const ROTATE_SNAP = 5;
/**
 * つまみのドラッグ：刻む前の角度と、前のポインターの向き。
 * 180° を越えて回し続けられるよう、前の向きからの差を足していく（上限で止めても、戻せばすぐ戻る）
 */
let rotateRaw = 0,
  rotateLast = 0;

/** マウスの位置を canvas の画素にする */
function canvasPoint(e) {
  const b = map.getBoundingClientRect();
  return { x: ((e.clientX - b.left) * map.width) / b.width, y: ((e.clientY - b.top) * map.height) / b.height };
}

/** マウスの位置を画像内の比率（0〜1）にする */
function coords(e) {
  const c = canvasPoint(e),
    r = mapRect();
  return { x: clamp((c.x - r.x) / r.w, 0, 1), y: clamp((c.y - r.y) / r.h, 0, 1) };
}

/** 表示の拡大率を z にする。canvas の点 (px, py) は動かさない */
function zoomView(z, px = map.width / 2, py = map.height / 2) {
  const v = state.mapView,
    nz = clamp(z, VIEW_MIN, VIEW_MAX);
  v.x = px - ((px - v.x) * nz) / v.z;
  v.y = py - ((py - v.y) * nz) / v.z;
  v.z = nz;
  viewRefresh();
}

/** 表示を全体に戻す */
export function fitView() {
  state.mapView = { z: 1, x: 0, y: 0 };
  viewRefresh();
}

function viewRefresh() {
  $('mapZoomText').textContent = `${Math.round(state.mapView.z * 100)}%`;
  if (ready()) mapDraw();
}

/** 回転つまみのドラッグ：枠の中心からポインターへの向きを角度にする */
function rotateTo(e) {
  const h = rotateHandle();
  if (!h) return;
  const c = canvasPoint(e),
    to = (Math.atan2(-(c.x - h.cx), -(c.y - h.cy)) * 180) / Math.PI,
    // 前の向きからの差を -180〜180° にして足す（-180° と 180° の境目で飛ばない）
    d = ((((to - rotateLast) % 360) + 540) % 360) - 180;
  rotateLast = to;
  rotateRaw = clamp(rotateRaw + d, -MAX_ROTATE, MAX_ROTATE);
  const deg = e.shiftKey ? Math.round(rotateRaw / ROTATE_SNAP) * ROTATE_SNAP : Math.round(rotateRaw);
  state.points[state.drag].r = clamp(deg, -MAX_ROTATE, MAX_ROTATE);
  sync();
}

export function bindMap() {
  let panFrom = null;

  map.onpointerdown = (e) => {
    if (!ready() || state.exporting) return;
    // 表示の移動：ホイールボタンのドラッグ、または Space を押しながらのドラッグ
    if (e.button === 1 || state.spaceHeld) {
      e.preventDefault();
      const c = canvasPoint(e);
      panFrom = { x: c.x - state.mapView.x, y: c.y - state.mapView.y };
      state.dragMode = 'pan';
      map.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    historyBegin('map');
    const { points } = state;
    const k = mapScale();
    // 選んでいる地点の回転つまみ（画面上で 12px 以内）
    const h = rotateHandle(),
      c = canvasPoint(e);
    if (h && Math.hypot(c.x - h.x, c.y - h.y) < 12 * k) {
      pause();
      state.drag = state.selected;
      state.dragMode = 'rotate';
      rotateRaw = rotateLast = points[state.selected].r;
      map.setPointerCapture(e.pointerId);
      return;
    }
    const q = coords(e),
      r = mapRect();
    // 近くの地点（画面上で 16px 以内）をつかむ。番号の丸と同じく表示の大きさで測る
    let hit = -1,
      dist = 16 * k;
    points.forEach((p, i) => {
      const a = cameraOf(p),
        d = Math.hypot((a.x - q.x) * r.w, (a.y - q.y) * r.h);
      if (d < dist) {
        dist = d;
        hit = i;
      }
    });
    state.dragMode = 'point';
    if (hit >= 0) {
      select(hit);
      state.drag = hit;
    } else if (state.mode === 'move' && state.selected >= 0) {
      points[state.selected].x = q.x;
      points[state.selected].y = q.y;
      state.drag = state.selected;
      sync();
    } else {
      // 新しい地点は、選んでいる地点と同じ拡大率（無ければ 350%）で、再生位置（赤い線）の時刻に入れる。
      // クオンタイズが ON なら、いちばん近い格子に吸い付ける
      const z = points[state.selected]?.z || 350,
        r = insertAt(
          points,
          state.firstStart,
          state.current,
          point(q.x, q.y, z),
          $('quantize').checked ? gridList() : 0,
        );
      if (!r.ok) {
        setStatus('この時刻には地点を入れられません（前後の地点と重なります）。再生位置をずらしてください');
        return;
      }
      state.firstStart = r.firstStart;
      select(r.index);
      // 再生位置を入れた地点へ（続けてクリックすると、その後ろに足していける）
      seekTo(startTimeOf(r.index), false);
      state.drag = state.selected;
    }
    map.setPointerCapture(e.pointerId);
  };
  // ホイールボタンの押し込みでブラウザの自動スクロールが始まらないようにする
  map.onmousedown = (e) => {
    if (e.button === 1) e.preventDefault();
  };
  map.onpointermove = (e) => {
    if (state.exporting) return;
    if (state.dragMode === 'pan' && panFrom) {
      const c = canvasPoint(e);
      state.mapView.x = c.x - panFrom.x;
      state.mapView.y = c.y - panFrom.y;
      if (state.spaceHeld) state.spacePanned = true;
      mapDraw();
      return;
    }
    if (state.drag < 0) return;
    if (state.dragMode === 'rotate') {
      rotateTo(e);
      return;
    }
    const q = coords(e);
    state.points[state.drag].x = q.x;
    state.points[state.drag].y = q.y;
    sync();
  };
  map.onpointerup =
    map.onpointercancel =
    map.onlostpointercapture =
      () => {
        const wasPan = state.dragMode === 'pan';
        panFrom = null;
        state.drag = -1;
        state.dragMode = 'point';
        if (!wasPan) historyEnd();
      };
  map.onpointerenter = () => (state.mapHover = true);
  map.onpointerleave = () => (state.mapHover = false);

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
      if (!ready() || state.exporting) return;
      // ⌘/Ctrl＋ホイール（トラックパッドのピンチを含む）：表示の拡大・縮小
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const c = canvasPoint(e);
        zoomView(state.mapView.z * Math.exp(-e.deltaY * 0.0025), c.x, c.y);
        return;
      }
      // ホイール：選んでいる地点の拡大率
      if (state.selected < 0) return;
      e.preventDefault();
      if (historyGroupKey() !== 'wheel') historyBegin('wheel');
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        if (historyGroupKey() === 'wheel') historyEnd();
      }, 300);
      update('z', clamp(state.points[state.selected].z + (e.deltaY < 0 ? 25 : -25), 100, MAX_ZOOM));
    },
    { passive: false },
  );
  window.addEventListener('pointerup', () => {
    const key = historyGroupKey();
    if (key && key !== 'wheel') historyEnd();
  });
  window.addEventListener('pointercancel', historyEnd);

  // 表示の拡大・縮小ボタン
  $('mapZoomIn').onclick = () => zoomView(VIEW_STEPS.find((z) => z > state.mapView.z + 1e-6) ?? VIEW_MAX);
  $('mapZoomOut').onclick = () =>
    zoomView([...VIEW_STEPS].reverse().find((z) => z < state.mapView.z - 1e-6) ?? VIEW_MIN);
  $('mapFit').onclick = fitView;

  for (const k of ['add', 'move'])
    $(k + 'Mode').onclick = () => {
      state.mode = k;
      $('addMode').classList.toggle('active', k === 'add');
      $('moveMode').classList.toggle('active', k === 'move');
    };
  $('clear').onclick = async () => {
    if (state.exporting || !state.points.length) return;
    pause();
    if (!(await confirmAction(`すべての地点（${state.points.length} 個）を削除します`))) return;
    state.points = [];
    state.firstStart = 0;
    state.selected = -1;
    sync();
  };
}
