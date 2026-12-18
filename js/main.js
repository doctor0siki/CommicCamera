'use strict';
const $ = (id) => document.getElementById(id);
const map = $('map'),
  preview = $('preview'),
  mc = map.getContext('2d');
let img = new Image(),
  imageData = '',
  points = [],
  selected = -1,
  mode = 'add',
  drag = -1,
  playing = false,
  exporting = false,
  raf = 0,
  current = 0,
  exportCancelled = false,
  firstStart = 0;
const W = 1280,
  H = 720,
  A = W / H;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const val = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const point = (x = 0.5, y = 0.5, z = 100) => ({
  x,
  y,
  z,
  r: 0,
  hold: 0.6,
  travel: 0.5,
  ease: 'smooth',
  zoomEase: 'same',
  rotationEase: 'same',
  curve: 0,
});
const easeNames = { smooth: 'スムーズ', linear: '一定', in: '加速', out: '減速', cut: '瞬間', snap: '急加速・急停止' };
const undoStack = [],
  redoStack = [];
let historyLast = null,
  historyGroup = null,
  historyRestoring = false,
  historyLoading = false;
function editSnapshot() {
  return {
    points: points.map((p) => ({ ...p })),
    firstStart,
    selected,
    img,
    imageData,
    bpm: bpmValue(),
    beats: $('beats').value,
    autoBeat: $('autoBeat').checked,
  };
}
function editSignature(p) {
  return JSON.stringify([p.points, p.firstStart, p.bpm, p.beats, p.autoBeat]);
}
function sameEdit(a, b) {
  return a && b && a.img === b.img && editSignature(a) === editSignature(b);
}
function historyButtons() {
  $('undo').disabled = exporting || imageReplacing || historyLoading || !undoStack.length;
  $('redo').disabled = exporting || imageReplacing || historyLoading || !redoStack.length;
}
function historyReset() {
  undoStack.length = redoStack.length = 0;
  historyGroup = null;
  historyLast = editSnapshot();
  historyButtons();
}
function historyCapture() {
  if (historyRestoring || historyLoading) return;
  let now = editSnapshot();
  if (historyLast && !sameEdit(historyLast, now)) {
    if (!historyGroup || !historyGroup.recorded) {
      undoStack.push(historyLast);
      if (undoStack.length > 100) undoStack.shift();
      if (historyGroup) historyGroup.recorded = true;
    }
    redoStack.length = 0;
  }
  historyLast = now;
  historyButtons();
}
function historyBegin(key) {
  historyGroup = { key, recorded: false };
}
function historyEnd() {
  historyGroup = null;
}
function historyStep(redo = false) {
  if (exporting || imageReplacing || historyLoading) return;
  historyEnd();
  historyCapture();
  let from = redo ? redoStack : undoStack,
    to = redo ? undoStack : redoStack;
  if (!from.length) return;
  let target = from.pop();
  to.push(editSnapshot());
  pause();
  let t = current;
  historyRestoring = true;
  try {
    points = target.points.map((p) => ({ ...p }));
    firstStart = target.firstStart;
    selected = target.selected;
    img = target.img;
    imageData = target.imageData;
    $('bpm').value = target.bpm;
    $('beats').value = target.beats;
    $('autoBeat').checked = target.autoBeat;
    sync();
    seekTo(t, false);
    historyLast = editSnapshot();
  } finally {
    historyRestoring = false;
    historyButtons();
  }
  $('status').textContent = redo ? 'Redo：編集をやり直しました' : 'Undo：編集を元に戻しました';
}
$('undo').onclick = () => historyStep(false);
$('redo').onclick = () => historyStep(true);
function ready() {
  return img.complete && img.naturalWidth > 0;
}
function mapRect() {
  let s = Math.min(map.width / img.naturalWidth, map.height / img.naturalHeight),
    w = img.naturalWidth * s,
    h = img.naturalHeight * s;
  return { x: (map.width - w) / 2, y: (map.height - h) / 2, w, h };
}
function camera(p) {
  let iw = img.naturalWidth,
    ih = img.naturalHeight;
  let scale = (Math.min(W / iw, H / ih) * p.z) / 100;
  let rad = (p.r * Math.PI) / 180;
  let ex = (Math.abs(Math.cos(rad)) * W + Math.abs(Math.sin(rad)) * H) / 2 / scale / iw,
    ey = (Math.abs(Math.sin(rad)) * W + Math.abs(Math.cos(rad)) * H) / 2 / scale / ih;
  return { x: ex >= 0.5 ? 0.5 : clamp(p.x, ex, 1 - ex), y: ey >= 0.5 ? 0.5 : clamp(p.y, ey, 1 - ey), scale, rad };
}
function drawFrame(c, p) {
  let ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  if (!ready() || !p) return;
  let a = camera(p),
    s = (a.scale * c.width) / W;
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(a.rad);
  ctx.scale(s, s);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -a.x * img.naturalWidth, -a.y * img.naturalHeight);
  ctx.restore();
}
function mapDraw(p = points[selected]) {
  mc.fillStyle = '#08090c';
  mc.fillRect(0, 0, map.width, map.height);
  if (!ready()) return;
  let r = mapRect();
  mc.drawImage(img, r.x, r.y, r.w, r.h);
  mc.fillStyle = '#0003';
  mc.fillRect(r.x, r.y, r.w, r.h);
  mc.save();
  mc.strokeStyle = '#f5cd52';
  mc.lineWidth = 3;
  mc.setLineDash([9, 7]);
  mc.beginPath();
  points.forEach((q, i) => {
    let a = camera(q),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h;
    if (!i) {
      mc.moveTo(x, y);
      return;
    }
    let p = points[i - 1];
    if (p.travel === 0 || p.ease === 'cut') {
      mc.lineTo(x, y);
      return;
    }
    for (let k = 1; k <= 40; k++) {
      let c = camera(transition(p, q, k / 40));
      mc.lineTo(r.x + c.x * r.w, r.y + c.y * r.h);
    }
  });
  mc.stroke();
  mc.restore();
  if (p) {
    let a = camera(p),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h,
      vw = (W / a.scale / img.naturalWidth) * r.w,
      vh = (H / a.scale / img.naturalHeight) * r.h;
    mc.save();
    mc.translate(x, y);
    mc.rotate(-a.rad);
    mc.fillStyle = '#f5cd5220';
    mc.fillRect(-vw / 2, -vh / 2, vw, vh);
    mc.strokeStyle = '#f5cd52';
    mc.lineWidth = 4;
    mc.strokeRect(-vw / 2, -vh / 2, vw, vh);
    mc.restore();
  }
  points.forEach((q, i) => {
    let a = camera(q),
      x = r.x + a.x * r.w,
      y = r.y + a.y * r.h;
    mc.beginPath();
    mc.arc(x, y, 15, 0, 2 * Math.PI);
    mc.fillStyle = i === selected ? '#f5cd52' : '#222630';
    mc.fill();
    mc.lineWidth = 2;
    mc.strokeStyle = '#f5cd52';
    mc.stroke();
    mc.fillStyle = i === selected ? '#111' : '#fff';
    mc.font = 'bold 17px sans-serif';
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    mc.fillText(i + 1, x, y);
  });
  $('mapInfo').textContent = `元画像 ${img.naturalWidth} × ${img.naturalHeight} px ｜ ${points.length} 地点`;
}
function cameraTotal() {
  return (
    (points.length ? firstStart : 0) +
    points.reduce((n, p, i) => n + p.hold + (i < points.length - 1 ? p.travel : 0), 0)
  );
}
function total() {
  return audioBuffer && ($('audioLength').checked || !points.length)
    ? Math.max(0, audioBuffer.duration - offset())
    : cameraTotal();
}
function easing(t, e) {
  switch (e) {
    case 'linear':
      return t;
    case 'in':
      return t * t;
    case 'out':
      return 1 - (1 - t) ** 2;
    case 'cut':
      return t >= 1 ? 1 : 0;
    case 'snap':
      return t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4;
    default:
      return t * t * (3 - 2 * t);
  }
}
function transition(p, q, t) {
  t = clamp(t, 0, 1);
  let u = easing(t, p.ease),
    uz = easing(t, p.zoomEase && p.zoomEase !== 'same' ? p.zoomEase : p.ease),
    ur = easing(t, p.rotationEase && p.rotationEase !== 'same' ? p.rotationEase : p.ease),
    dx = q.x - p.x,
    dy = q.y - p.y,
    b = (p.curve || 0) / 100,
    aspect = ready() ? img.naturalWidth / img.naturalHeight : A,
    arc = 2 * u * (1 - u) * b;
  return {
    x: p.x + dx * u - (dy / aspect) * arc,
    y: p.y + dy * u + dx * aspect * arc,
    z: p.z * Math.pow(q.z / p.z, uz),
    r: p.r + (q.r - p.r) * ur,
  };
}
function at(t) {
  if (!points.length) return point();
  t = Math.max(0, t - firstStart);
  for (let i = 0; i < points.length; i++) {
    let p = points[i];
    if (t < p.hold || i === points.length - 1) return p;
    t -= p.hold;
    if (p.travel > 0 && t < p.travel) {
      return transition(p, points[i + 1], t / p.travel);
    }
    t -= p.travel;
  }
  return points.at(-1);
}
function startTime(i) {
  return firstStart + points.slice(0, i).reduce((n, p) => n + p.hold + p.travel, 0);
}
function clock(t) {
  current = clamp(t, 0, total());
  $('scrub').max = Math.max(0.01, total());
  $('scrub').value = current;
  $('clock').textContent = `${current.toFixed(2)} / ${total().toFixed(2)} 秒`;
  waveDraw();
}
function changeStart(i, t) {
  if (exporting || i < 0 || i >= points.length) return false;
  if (i === 0) {
    if (!Number.isFinite(t) || t < 0 || t > 3600) {
      $('status').textContent = '開始時刻は0〜3600秒で指定してください';
      return false;
    }
    pause();
    firstStart = t;
    selected = 0;
    sync();
    $('status').textContent = `地点 1 の開始時刻を ${t.toFixed(2)} 秒に変更しました`;
    return true;
  }
  let prev = points[i - 1],
    min = startTime(i - 1) + prev.hold,
    travel = t - min;
  if (!Number.isFinite(t) || travel < -0.000001 || travel > 3600.000001) {
    $('status').textContent =
      `開始時刻は ${min.toFixed(2)} ～ ${(min + 3600).toFixed(2)} 秒の範囲で指定してください（前の地点の停止時間を変更すると調整できます）`;
    return false;
  }
  pause();
  prev.travel = Math.max(0, Math.min(3600, travel));
  selected = i;
  sync();
  $('status').textContent = `地点 ${i + 1} の開始時刻を ${startTime(i).toFixed(2)} 秒に変更しました`;
  return true;
}
function editStart(td, i) {
  if (exporting || i < 0 || td.querySelector('input')) return;
  pause();
  let original = startTime(i),
    input = document.createElement('input');
  input.type = 'number';
  input.step = '0.01';
  input.min = '0';
  input.value = original.toFixed(2);
  input.setAttribute('aria-label', `地点 ${i + 1} の開始時刻（秒）`);
  td.replaceChildren(input);
  let done = false;
  function finish(commit) {
    if (done) return;
    done = true;
    let v = input.value.trim();
    td.textContent = original.toFixed(2) + ' s';
    if (commit) {
      if (v === '') {
        $('status').textContent = '開始時刻を入力してください';
        return;
      }
      changeStart(i, Number(v));
    }
  }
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
function renderTable() {
  let t = firstStart;
  $('points').replaceChildren();
  points.forEach((p, i) => {
    let a = camera(p),
      tr = document.createElement('tr');
    if (i === selected) tr.className = 'selected';
    let cells = [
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
      let td = document.createElement('td');
      td.textContent = s;
      if (j === 1) {
        td.className = 'start-editable';
        td.title = 'ダブルクリックで開始時刻を編集';
        if (i >= 0) {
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
      }
      tr.append(td);
    });
    let action = document.createElement('td'),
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
      if (!exporting) select(i);
    };
    $('points').append(tr);
    t += p.hold + p.travel;
  });
}
function sync() {
  beatRefresh();
  let p = points[selected];
  $('pointTitle').textContent = p ? `地点 ${selected + 1}` : '地点を選択';
  for (let k of [
    'zoom',
    'zoomN',
    'rotation',
    'rotationN',
    'hold',
    'travel',
    'ease',
    'zoomEase',
    'rotationEase',
    'curve',
    'curveN',
    'remove',
    'up',
    'down',
    'duplicate',
    'fit',
  ])
    $(k).disabled = !p || exporting;
  if (p) {
    $('zoom').value = $('zoomN').value = p.z;
    $('rotation').value = $('rotationN').value = p.r;
    $('hold').value = p.hold;
    $('travel').value = p.travel;
    $('ease').value = p.ease;
    $('zoomEase').value = p.zoomEase || 'same';
    $('rotationEase').value = p.rotationEase || 'same';
    $('curve').value = $('curveN').value = p.curve || 0;
  }
  $('up').disabled = selected <= 0 || exporting;
  $('down').disabled = selected < 0 || selected >= points.length - 1 || exporting;
  renderTable();
  mapDraw();
  drawFrame(preview, p || point());
  clock(p ? startTime(selected) : 0);
  audioRefresh();
  historyCapture();
}
function pause() {
  metroStop();
  playToken++;
  playing = false;
  cancelAnimationFrame(raf);
  stopAudio();
  $('play').textContent = '▶ 再生';
  $('audioPlay').textContent = '▶ BGM / プレビュー再生';
}
function select(i) {
  pause();
  selected = i;
  sync();
}
function update(k, v) {
  if (selected < 0 || exporting) return;
  pause();
  points[selected][k] = v;
  sync();
}
function coords(e) {
  let b = map.getBoundingClientRect(),
    r = mapRect();
  return {
    x: clamp((((e.clientX - b.left) * map.width) / b.width - r.x) / r.w, 0, 1),
    y: clamp((((e.clientY - b.top) * map.height) / b.height - r.y) / r.h, 0, 1),
  };
}
map.onpointerdown = (e) => {
  if (!ready() || exporting) return;
  historyBegin('map');
  let q = coords(e),
    r = mapRect();
  let hit = -1,
    dist = 25;
  points.forEach((p, i) => {
    let a = camera(p),
      d = Math.hypot((a.x - q.x) * r.w, (a.y - q.y) * r.h);
    if (d < dist) {
      dist = d;
      hit = i;
    }
  });
  if (hit >= 0) {
    select(hit);
    drag = hit;
  } else if (mode === 'move' && selected >= 0) {
    points[selected].x = q.x;
    points[selected].y = q.y;
    drag = selected;
    sync();
  } else {
    let z = points[selected]?.z || 350;
    if (!points.length) firstStart = current;
    else if ($('autoBeat').checked) fitBeat(points[points.length - 1]);
    points.push(point(q.x, q.y, z));
    select(points.length - 1);
    drag = selected;
  }
  map.setPointerCapture(e.pointerId);
};
map.onpointermove = (e) => {
  if (drag < 0 || exporting) return;
  let q = coords(e);
  points[drag].x = q.x;
  points[drag].y = q.y;
  sync();
};
map.onpointerup =
  map.onpointercancel =
  map.onlostpointercapture =
    () => {
      drag = -1;
      historyEnd();
    };
document.addEventListener(
  'pointerdown',
  (e) => {
    if (historyGroup?.key === 'wheel') historyEnd();
  },
  true,
);
let wheelHistoryTimer;
map.addEventListener(
  'wheel',
  (e) => {
    if (selected < 0 || exporting) return;
    e.preventDefault();
    if (historyGroup?.key !== 'wheel') historyBegin('wheel');
    clearTimeout(wheelHistoryTimer);
    wheelHistoryTimer = setTimeout(() => {
      if (historyGroup?.key === 'wheel') historyEnd();
    }, 300);
    update('z', clamp(points[selected].z + (e.deltaY < 0 ? 25 : -25), 100, 1000));
  },
  { passive: false },
);
for (let id of ['zoom', 'rotation', 'curve']) {
  $(id).addEventListener('pointerdown', () => historyBegin(id));
  $(id).addEventListener('change', historyEnd);
}
window.addEventListener('pointerup', () => {
  if (historyGroup && historyGroup.key !== 'wheel') historyEnd();
});
window.addEventListener('pointercancel', historyEnd);
for (let k of ['add', 'move'])
  $(k + 'Mode').onclick = () => {
    mode = k;
    $('addMode').classList.toggle('active', k === 'add');
    $('moveMode').classList.toggle('active', k === 'move');
  };
$('clear').onclick = () => {
  if (exporting) return;
  pause();
  points = [];
  firstStart = 0;
  selected = -1;
  sync();
};
for (let [id, key, min, max] of [
  ['zoom', 'z', 100, 1000],
  ['zoomN', 'z', 100, 1000],
  ['rotation', 'r', -30, 30],
  ['rotationN', 'r', -30, 30],
  ['hold', 'hold', 0, 120],
  ['travel', 'travel', 0, 3600],
])
  $(id).addEventListener(id === 'zoom' || id === 'rotation' ? 'input' : 'change', (e) =>
    update(key, clamp(val(e.target.value, points[selected]?.[key]), min, max)),
  );
$('ease').onchange = (e) => update('ease', e.target.value);
for (let id of ['zoomEase', 'rotationEase']) {
  let el = $(id);
  el.innerHTML = '<option value="same">移動と同じ</option>' + $('ease').innerHTML;
  el.onchange = (e) => update(id, e.target.value);
}
$('curve').oninput = (e) => update('curve', clamp(val(e.target.value), -100, 100));
$('curveN').onchange = (e) => update('curve', clamp(val(e.target.value), -100, 100));
function deletePoint(i) {
  if (exporting || i < 0 || i >= points.length) return;
  pause();
  let oldSelected = selected,
    nextStart = i < points.length - 1 ? startTime(i + 1) : null;
  if (i === 0 && nextStart !== null) firstStart = nextStart;
  else if (i > 0 && nextStart !== null) {
    let prev = points[i - 1];
    prev.travel = nextStart - startTime(i - 1) - prev.hold;
  }
  points.splice(i, 1);
  if (!points.length) firstStart = 0;
  selected = oldSelected === i ? Math.min(i, points.length - 1) : oldSelected > i ? oldSelected - 1 : oldSelected;
  sync();
  $('status').textContent = `地点 ${i + 1} を削除しました（他の地点の時刻を保持）`;
}
$('remove').onclick = () => deletePoint(selected);
$('duplicate').onclick = () => {
  if (selected < 0) return;
  points.splice(selected + 1, 0, { ...points[selected] });
  select(selected + 1);
};
for (let [id, dir] of [
  ['up', -1],
  ['down', 1],
])
  $(id).onclick = () => {
    let j = selected + dir;
    if (j < 0 || j >= points.length) return;
    [points[selected], points[j]] = [points[j], points[selected]];
    select(j);
  };
$('fit').onclick = () => {
  if (selected < 0) return;
  Object.assign(points[selected], { x: 0.5, y: 0.5, z: 100, r: 0 });
  sync();
};
let scrubResume = false;
$('scrub').onpointerdown = () => {
  scrubResume = playing;
  pause();
};
$('scrub').oninput = (e) => {
  if (exporting) return;
  seekTo(+e.target.value, false);
};
$('scrub').onchange = () => {
  if (!exporting && scrubResume && current < total() - 0.01) $('play').onclick();
  scrubResume = false;
};
$('play').onclick = async () => {
  if (exporting) return;
  if ((!points.length && !audioBuffer) || total() <= 0) {
    $('status').textContent = 'BGMを読み込むか、地点を追加してください';
    return;
  }
  if (playing) {
    pause();
    return;
  }
  if (current >= total() - 0.01) current = 0;
  let token = ++playToken;
  playing = true;
  $('play').textContent = 'Ⅱ 一時停止';
  $('audioPlay').textContent = 'Ⅱ 一時停止';
  try {
    let useAudioClock = !!audioBuffer || $('metro').checked;
    if (useAudioClock) {
      await audioContext().resume();
      if (token !== playToken || !playing) return;
    }
    let base = current,
      start = useAudioClock ? ac.currentTime : performance.now() / 1000,
      hasAudio = useAudioClock;
    if (audioBuffer) startAudio(base, ac.destination);
    metroStart(base, start, useAudioClock);
    function tick() {
      if (!playing || token !== playToken) return;
      let t = Math.min(total(), base + (hasAudio ? ac.currentTime : performance.now() / 1000) - start);
      clock(t);
      let p = at(t);
      drawFrame(preview, p);
      mapDraw(p);
      if (t >= total()) pause();
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  } catch (e) {
    pause();
    $('status').textContent = 'BGM再生エラー：' + e.message;
  }
};
function rewind() {
  if (exporting) return;
  pause();
  clock(0);
  drawFrame(preview, at(0));
  mapDraw(at(0));
}
$('rewind').onclick = $('audioRewind').onclick = $('stop').onclick = rewind;
function read(file) {
  return new Promise((ok, no) => {
    let f = new FileReader();
    f.onload = () => ok(f.result);
    f.onerror = no;
    f.readAsDataURL(file);
  });
}
function loadImage(src, ps) {
  pause();
  return new Promise((ok, no) => {
    let a = new Image();
    a.onload = () => {
      img = a;
      imageData = src;
      firstStart = 0;
      points = ps || [point(0.5, 0.5, 100)];
      selected = points.length ? 0 : -1;
      sync();
      ok();
    };
    a.onerror = no;
    a.src = src;
  });
}
let imageReplacing = false;
async function replaceEditingImage(file) {
  if (!file || exporting || imageReplacing) return;
  imageReplacing = true;
  historyButtons();
  for (let id of ['openImage', 'replaceImage', 'loadProject', 'export']) $(id).disabled = true;
  pause();
  try {
    let src = await read(file),
      a = new Image();
    await new Promise((ok, no) => {
      a.onload = ok;
      a.onerror = no;
      a.src = src;
    });
    if (!a.naturalWidth || !a.naturalHeight) throw Error('invalid image');
    if (exporting) return;
    pause();
    let t = current,
      oldRatio = ready() ? img.naturalWidth / img.naturalHeight : 0;
    img = a;
    imageData = src;
    sync();
    seekTo(t, false);
    let changed = oldRatio && Math.abs(oldRatio / (a.naturalWidth / a.naturalHeight) - 1) > 0.01;
    $('status').textContent =
      `画像を差し替えました：${file.name} ｜ ${points.length}地点・BGM・再生位置を保持` +
      (changed ? ' ｜ 縦横比が異なるため構図を確認してください' : '');
  } catch (e) {
    $('status').textContent = '画像を開けませんでした（元の画像・編集内容を保持）';
  } finally {
    imageReplacing = false;
    historyButtons();
    for (let id of ['openImage', 'replaceImage', 'loadProject', 'export']) $(id).disabled = exporting;
  }
}
$('openImage').onclick = $('replaceImage').onclick = () => {
  if (!exporting && !imageReplacing) $('imageFile').click();
};
$('imageFile').onchange = async (e) => {
  let f = e.target.files[0];
  e.target.value = '';
  await replaceEditingImage(f);
};
function save(blob, name) {
  let u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
$('saveProject').onclick = () => {
  if (ready())
    save(
      new Blob(
        [
          JSON.stringify({
            version: 2,
            image: imageData,
            points,
            firstStart,
            bpm: bpmValue(),
            beats: +$('beats').value,
            autoBeat: $('autoBeat').checked,
            seekPlay: $('seekPlay').checked,
            metro: $('metro').checked,
            metroVolume: +$('metroVolume').value,
            audio: audioData
              ? {
                  data: audioData,
                  name: audioName,
                  offset: offset(),
                  volume: +$('volume').value,
                  match: $('audioLength').checked,
                  include: $('includeAudio').checked,
                }
              : null,
          }),
        ],
        { type: 'application/json' },
      ),
      'comic-camera-project.json',
    );
};
$('loadProject').onclick = () => $('projectFile').click();
$('projectFile').onchange = async (e) => {
  if (!e.target.files[0] || exporting) return;
  historyLoading = true;
  historyButtons();
  try {
    let p = JSON.parse(await e.target.files[0].text());
    if (
      ![1, 2].includes(p.version) ||
      typeof p.image !== 'string' ||
      !p.image.startsWith('data:image/') ||
      !Array.isArray(p.points)
    )
      throw 0;
    let ps = p.points.map((q) => ({
      x: clamp(val(q.x, 0.5), 0, 1),
      y: clamp(val(q.y, 0.5), 0, 1),
      z: clamp(val(q.z, 100), 100, 1000),
      r: clamp(val(q.r), -30, 30),
      hold: clamp(val(q.hold), 0, 120),
      travel: clamp(val(q.travel), 0, 3600),
      ease: Object.hasOwn(easeNames, q.ease) ? q.ease : 'smooth',
      zoomEase: Object.hasOwn(easeNames, q.zoomEase) ? q.zoomEase : 'same',
      rotationEase: Object.hasOwn(easeNames, q.rotationEase) ? q.rotationEase : 'same',
      curve: clamp(val(q.curve), -100, 100),
    }));
    await loadImage(p.image, ps);
    firstStart = clamp(val(p.firstStart), 0, 3600);
    $('bpm').value = clamp(val(p.bpm, 180), 20, 400);
    $('beats').value = [1, 2, 4, 8, 16].includes(+p.beats) ? +p.beats : 1;
    $('autoBeat').checked = p.autoBeat !== false;
    $('seekPlay').checked = p.seekPlay !== false;
    $('metro').checked = p.metro !== false;
    $('metroVolume').value = clamp(val(p.metroVolume, 45), 0, 100);
    $('metroVolText').textContent = $('metroVolume').value + '%';
    sync();
    clearAudio();
    if (p.audio?.data) {
      await loadAudio(p.audio.data, p.audio.name);
      $('audioOffset').value = clamp(val(p.audio.offset), 0, Math.max(0, audioBuffer.duration - 0.01));
      $('volume').value = clamp(val(p.audio.volume, 100), 0, 100);
      $('audioLength').checked = p.audio.match !== false;
      $('includeAudio').checked = p.audio.include !== false;
      audioRefresh();
    }
    $('status').textContent = 'プロジェクトを読み込みました';
  } catch {
    $('status').textContent = 'プロジェクトを開けませんでした';
  }
  e.target.value = '';
  historyLoading = false;
  historyReset();
};
function formats(withAudio = false) {
  return (
    withAudio
      ? [
          'video/mp4;codecs=avc1.420034,mp4a.40.2',
          'video/mp4;codecs=avc1.42001f,mp4a.40.2',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : [
          'video/mp4;codecs=avc1.420034',
          'video/mp4;codecs=avc1.42001f',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ]
  ).filter((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
}
let fm = formats();
$('format').textContent = fm[0]?.includes('mp4') ? 'MP4 対応' : fm.length ? 'WebM 対応' : '書き出し非対応';
function lock(on) {
  exporting = on;
  for (let id of [
    'openImage',
    'replaceImage',
    'loadProject',
    'saveProject',
    'addMode',
    'moveMode',
    'clear',
    'play',
    'stop',
    'scrub',
    'res',
    'fps',
    'export',
    'openAudio',
    'audioPlay',
    'removeAudio',
    'volume',
    'audioOffset',
    'audioLength',
    'includeAudio',
    'stamp',
    'rewind',
    'audioRewind',
    'bpm',
    'beats',
    'autoBeat',
    'alignBeat',
    'seekPlay',
    'metro',
    'metroVolume',
  ])
    $(id).disabled = on;
  historyButtons();
  $('cancel').hidden = !on;
  $('progress').style.display = on ? 'block' : 'none';
  sync();
  if (!on) audioRefresh();
}
$('cancel').onclick = () => {
  exportCancelled = true;
};
$('export').onclick = async () => {
  if (exporting || imageReplacing || !ready() || !points.length || total() <= 0) {
    $('status').textContent = '地点を追加して、停止・移動時間を設定してください';
    return;
  }
  let withAudio = !!audioBuffer && $('includeAudio').checked,
    choices = formats(withAudio);
  if (!choices.length || !preview.captureStream) {
    $('status').textContent = 'このブラウザでは動画の書き出しに対応していません';
    return;
  }
  pause();
  lock(true);
  exportCancelled = false;
  let c = document.createElement('canvas'),
    width = +$('res').value,
    fps = +$('fps').value;
  c.width = width;
  c.height = (width * 9) / 16;
  let duration = total(),
    stream,
    rec,
    dest,
    parts = [],
    recError = null;
  try {
    drawFrame(c, at(0));
    stream = c.captureStream(fps);
    if (withAudio) {
      await audioContext().resume();
      dest = ac.createMediaStreamDestination();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    for (let type of choices) {
      try {
        rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: width >= 3840 ? 35000000 : 12000000 });
        break;
      } catch {}
    }
    if (!rec) throw Error('動画エンコーダーを開始できません');
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    let done = new Promise((resolve) => {
      rec.onstop = resolve;
      rec.onerror = (e) => {
        recError = e.error || Error('録画に失敗しました');
        resolve();
      };
    });
    rec.start(250);
    if (withAudio) startAudio(0, dest);
    let start = withAudio ? ac.currentTime : performance.now() / 1000;
    await new Promise((resolve) => {
      function tick(now) {
        if (exportCancelled || recError) {
          resolve();
          return;
        }
        let t = Math.min(duration, (withAudio ? ac.currentTime : now / 1000) - start);
        drawFrame(c, at(t));
        drawFrame(preview, at(t));
        clock(t);
        $('progress').value = t / duration;
        $('status').textContent = `書き出し中 ${Math.round((t / duration) * 100)}%`;
        if (t >= duration) resolve();
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    stopAudio();
    if (rec.state !== 'inactive') rec.stop();
    await done;
    if (recError) throw recError;
    if (exportCancelled) {
      $('status').textContent = '書き出しを中止しました';
    } else {
      let type = rec.mimeType || choices[0],
        ext = type.includes('mp4') ? 'mp4' : 'webm';
      let blob = new Blob(parts, { type });
      if (!blob.size) throw Error('動画が空でした');
      save(blob, `comic-camera.${ext}`);
      $('status').textContent = `書き出し完了：${ext.toUpperCase()} / ${width} × ${c.height}`;
    }
  } catch (e) {
    $('status').textContent = '書き出しエラー：' + e.message;
  } finally {
    stopAudio();
    if (rec && rec.state !== 'inactive') rec.stop();
    stream?.getTracks().forEach((t) => t.stop());
    lock(false);
  }
};
let ac = null,
  audioBuffer = null,
  audioData = '',
  audioName = '',
  source = null,
  gain = null,
  playToken = 0,
  peaks = null,
  audioLoadToken = 0;
const wave = $('wave'),
  wc = wave.getContext('2d');
let metroTimer = 0,
  metroNodes = new Set(),
  metroBase = 0,
  metroEpoch = 0,
  metroUsesAudio = false,
  metroNext = null;
function metroStop() {
  clearInterval(metroTimer);
  metroTimer = 0;
  metroNext = null;
  for (let n of metroNodes) {
    try {
      n.stop();
      n.disconnect();
    } catch {}
  }
  metroNodes.clear();
}
function metroTime() {
  return metroBase + (metroUsesAudio ? ac.currentTime : performance.now() / 1000) - metroEpoch;
}
function metroClick(when, accent) {
  let n = ac.createOscillator(),
    g = ac.createGain(),
    v = (+$('metroVolume').value / 100) * 0.25;
  n.type = 'triangle';
  n.frequency.setValueAtTime(accent ? 1500 : 980, when);
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(v, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
  n.connect(g);
  g.connect(ac.destination);
  metroNodes.add(n);
  n.onended = () => {
    metroNodes.delete(n);
    n.disconnect();
    g.disconnect();
  };
  n.start(when);
  n.stop(when + 0.045);
}
function metroSchedule() {
  if (!playing || exporting || !$('metro').checked || !ac || ac.state !== 'running') return;
  let now = metroTime(),
    beat = 60 / bpmValue(),
    end = total();
  if (metroNext === null) metroNext = Math.ceil((now - firstStart - 0.008) / beat);
  while (firstStart + metroNext * beat < now - 0.025) metroNext++;
  while (firstStart + metroNext * beat <= now + 0.12 && firstStart + metroNext * beat < end) {
    let t = firstStart + metroNext * beat;
    if (t >= 0 && +$('metroVolume').value > 0)
      metroClick(ac.currentTime + Math.max(0.002, t - now), metroNext % 4 === 0);
    metroNext++;
  }
}
function metroStart(base, epoch, useAudioClock) {
  metroStop();
  metroBase = base;
  metroEpoch = epoch;
  metroUsesAudio = useAudioClock;
  if ($('metro').checked) {
    metroSchedule();
    metroTimer = setInterval(metroSchedule, 25);
  }
}
function metroReset() {
  metroStop();
  if (!playing || exporting || !$('metro').checked) return;
  audioContext()
    .resume()
    .then(() => {
      if (!playing || exporting || !$('metro').checked || metroTimer) return;
      metroSchedule();
      metroTimer = setInterval(metroSchedule, 25);
    })
    .catch(() => {});
}
$('metro').onchange = metroReset;
$('metroVolume').oninput = () => {
  $('metroVolText').textContent = $('metroVolume').value + '%';
};
function audioContext() {
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  return ac;
}
function offset() {
  return audioBuffer ? clamp(val($('audioOffset').value), 0, Math.max(0, audioBuffer.duration - 0.01)) : 0;
}
function stopAudio() {
  if (source) {
    try {
      source.stop();
    } catch {}
    try {
      source.disconnect();
    } catch {}
    source = null;
  }
  if (gain) {
    try {
      gain.disconnect();
    } catch {}
    gain = null;
  }
}
function startAudio(t, destination) {
  stopAudio();
  if (!audioBuffer) return;
  let off = offset() + t;
  if (off >= audioBuffer.duration) return;
  source = ac.createBufferSource();
  source.buffer = audioBuffer;
  gain = ac.createGain();
  gain.gain.value = +$('volume').value / 100;
  source.connect(gain);
  gain.connect(destination);
  source.start(0, off);
}
function buildPeaks(b) {
  let n = 4096,
    arr = new Float32Array(n),
    channels = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  for (let i = 0; i < n; i++) {
    let from = Math.floor((i * b.length) / n),
      to = Math.min(b.length, Math.max(from + 1, Math.floor(((i + 1) * b.length) / n))),
      v = 0;
    for (let j = from; j < to; j++) for (let c of channels) v = Math.max(v, Math.abs(c[j]));
    arr[i] = v;
  }
  return arr;
}
function waveDraw() {
  let w = wave.width,
    h = wave.height,
    d = total();
  wc.fillStyle = '#0d1016';
  wc.fillRect(0, 0, w, h);
  if (d <= 0) {
    $('stamp').disabled = true;
    wc.fillStyle = '#a4a9b7';
    wc.font = '16px sans-serif';
    wc.textAlign = 'center';
    wc.fillText('BGMまたはカメラ地点を追加してください', w / 2, h / 2);
    return;
  }
  let mid = 59;
  wc.strokeStyle = '#637a9a';
  wc.lineWidth = 1;
  wc.beginPath();
  if (audioBuffer && peaks)
    for (let x = 0; x < w; x++) {
      let t = offset() + (x / w) * d;
      if (t > audioBuffer.duration) break;
      let k = Math.min(peaks.length - 1, Math.floor((t / audioBuffer.duration) * peaks.length)),
        v = peaks[k] * 43;
      wc.moveTo(x, mid - v);
      wc.lineTo(x, mid + v);
    }
  wc.stroke();
  let beat = 60 / bpmValue(),
    stride = Math.max(1, Math.ceil((4 * d) / w / beat));
  for (let j = Math.ceil(-firstStart / beat / stride) * stride; firstStart + j * beat <= d; j += stride) {
    let t = firstStart + j * beat;
    if (t < 0) continue;
    let x = (t / d) * w;
    wc.fillStyle = j % 4 === 0 ? '#4b759a99' : '#4b759a40';
    wc.fillRect(x, 15, j % 4 === 0 ? 2 : 1, 88);
  }
  let step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((x) => d / x <= 12) || 600;
  wc.font = '12px sans-serif';
  wc.textAlign = 'left';
  for (let t = 0; t <= d; t += step) {
    let x = (t / d) * w;
    wc.fillStyle = '#ffffff22';
    wc.fillRect(x, 14, 1, 88);
    wc.fillStyle = '#a4a9b7';
    wc.fillText(t.toFixed(step < 1 ? 1 : 0) + 's', x + 3, 116);
  }
  points.forEach((p, i) => {
    let t = startTime(i);
    if (t > d) return;
    let x = (t / d) * w;
    wc.fillStyle = '#f5cd52';
    wc.fillRect(x, 0, 2, 100);
    wc.fillText(String(i + 1), x + 4, 12);
  });
  wc.fillStyle = '#ff6868';
  wc.fillRect(Math.min(w - 2, (current / d) * w), 0, 2, h);
  $('stamp').disabled = exporting || selected < 0;
}
function audioRefresh() {
  let b = audioBuffer;
  $('audioName').textContent = b ? audioName : '未設定';
  $('removeAudio').disabled = !b || exporting;
  $('audioPlay').disabled = !b || exporting;
  $('audioOffset').max = b ? Math.max(0, b.duration - 0.01) : 0;
  $('volText').textContent = $('volume').value + '%';
  $('audioInfo').textContent = b
    ? `BGM ${b.duration.toFixed(2)} 秒 ｜ カメラ経路 ${cameraTotal().toFixed(2)} 秒 ｜ 動画 ${total().toFixed(2)} 秒`
    : 'BGMを読み込むと波形が表示されます。';
  $('format').textContent = formats(!!b && $('includeAudio').checked)[0]?.includes('mp4')
    ? 'MP4 対応'
    : formats(!!b && $('includeAudio').checked).length
      ? 'WebM 対応'
      : '書き出し非対応';
  clock(current);
  waveDraw();
}
function clearAudio() {
  audioLoadToken++;
  pause();
  audioBuffer = null;
  audioData = '';
  audioName = '';
  peaks = null;
  $('audioOffset').value = 0;
  audioRefresh();
}
async function loadAudio(data, name) {
  let token = ++audioLoadToken;
  pause();
  let bytes = await (await fetch(data)).arrayBuffer(),
    b = await audioContext().decodeAudioData(bytes);
  if (token !== audioLoadToken) return;
  audioBuffer = b;
  audioData = data;
  audioName = name || 'BGM';
  peaks = buildPeaks(b);
  $('audioOffset').value = 0;
  audioRefresh();
}
$('audioPlay').onclick = () => $('play').onclick();
$('openAudio').onclick = () => $('audioFile').click();
$('audioFile').onchange = async (e) => {
  let f = e.target.files[0];
  if (!f || exporting) return;
  try {
    $('status').textContent = 'BGMを解析中…';
    await loadAudio(await read(f), f.name);
    $('status').textContent = 'BGMを読み込みました';
  } catch (e) {
    $('status').textContent = 'BGMを開けません：' + e.message;
  } finally {
    $('audioFile').value = '';
  }
};
$('removeAudio').onclick = clearAudio;
$('volume').oninput = () => {
  if (gain) gain.gain.value = +$('volume').value / 100;
  $('volText').textContent = $('volume').value + '%';
};
for (let id of ['audioOffset', 'audioLength', 'includeAudio'])
  $(id).onchange = () => {
    pause();
    $('audioOffset').value = offset();
    audioRefresh();
    drawFrame(preview, at(current));
    mapDraw(at(current));
  };
wave.onpointerdown = (e) => {
  if (exporting || total() <= 0) return;
  let r = wave.getBoundingClientRect();
  seekTo(clamp((e.clientX - r.left) / r.width, 0, 1) * total(), $('seekPlay').checked || playing);
};
$('stamp').onclick = () => {
  if (selected < 0 || exporting) return;
  changeStart(selected, current);
};
function bpmValue() {
  return clamp(val($('bpm').value, 180) || 180, 20, 400);
}
function beatInterval() {
  return (60 / bpmValue()) * (+$('beats').value || 1);
}
function beatRefresh() {
  $('beatStatus').textContent = '';
  $('beatInfo').textContent = `${beatInterval().toFixed(3)} 秒 / 地点`;
  $('alignBeat').disabled = exporting;
  $('alignBeat').title =
    points.length === 0
      ? '最初の地点を追加してから均等配置できます'
      : '最初の地点を基準に既存・新規地点を拍間隔に設定します';
}
function fitBeat(p) {
  let interval = beatInterval();
  let sum = p.hold + p.travel;
  let ratio = sum > 0 ? p.hold / sum : 0;
  p.hold = interval * ratio;
  p.travel = interval - p.hold;
}
$('alignBeat').onclick = () => {
  if (exporting) return;
  pause();
  $('autoBeat').checked = true;
  if (!points.length) {
    beatRefresh();
    historyCapture();
    $('beatStatus').textContent = $('status').textContent =
      'BPM自動配置をONにしました。画像上をクリックして最初の地点を追加してください。';
    return;
  }
  points.slice(0, -1).forEach(fitBeat);
  if (points.length === 1) fitBeat(points[0]);
  sync();
  $('beatStatus').textContent = $('status').textContent =
    points.length === 1
      ? `地点1の ${firstStart.toFixed(2)} 秒を基準に設定しました。次の地点から ${beatInterval().toFixed(3)} 秒間隔で追加されます。`
      : `地点1の ${firstStart.toFixed(2)} 秒を基準に ${bpmValue()} BPM / ${$('beats').value}拍間隔で ${points.length} 地点を配置しました`;
};
$('bpm').onchange = () => {
  $('bpm').value = bpmValue();
  beatRefresh();
  waveDraw();
  metroReset();
  historyCapture();
};
$('beats').onchange = () => {
  beatRefresh();
  waveDraw();
  historyCapture();
};
$('autoBeat').onchange = historyCapture;
function seekTo(t, autoplay) {
  if (exporting) return;
  let d = total();
  pause();
  clock(clamp(t, 0, d));
  let p = at(current);
  drawFrame(preview, p);
  mapDraw(p);
  if (autoplay && current < d - 0.01) $('play').onclick();
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing || exporting) return;
  if (e.target.closest('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable=true]')) return;
  let k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') {
    e.preventDefault();
    if (!e.repeat) historyStep(k === 'y' || e.shiftKey);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || exporting || e.isComposing) return;
  if (e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  e.preventDefault();
  if (!e.repeat) $('play').onclick();
});
async function loadDefaultAudio() {
  const msg = $('defaultAudioStatus');
  if (location.protocol === 'file:') {
    msg.textContent = '自動BGMは起動ランチャーから利用できます';
    return;
  }
  if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
  const token = audioLoadToken;
  try {
    msg.textContent = '既定BGMを読込中…';
    let res = await fetch('./default-bgm', { cache: 'no-store' });
    if (!res.ok) throw Error('既定の音源が見つかりません');
    let blob = await res.blob(),
      data = await read(blob);
    if (token !== audioLoadToken || audioBuffer) {
      msg.textContent = '';
      return;
    }
    await loadAudio(data, 'TennoTogetherShortMix.m4a');
    msg.textContent = '既定BGMを自動読込';
  } catch (e) {
    msg.textContent = '自動読込できません：BGMを開くから選択してください';
  }
}
loadDefaultAudio();
