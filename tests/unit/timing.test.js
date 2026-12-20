import { describe, it, expect } from 'vitest';
import { point } from '../../js/core/camera.js';
import {
  starts,
  moveStart,
  setHold,
  setTravel,
  duplicateAfter,
  swapShots,
  moveShot,
  quantize,
  insertAt,
} from '../../js/core/timing.js';

/** 開始時刻・停止時間を指定して地点を並べる（移動時間は次の開始時刻から決まる） */
function make(startList, holds, lastTravel = 0.5) {
  const pts = startList.map((s, i) => ({ ...point(), hold: holds[i] ?? 0.2, travel: 0 }));
  pts.forEach((p, i) => {
    p.travel = i < pts.length - 1 ? startList[i + 1] - startList[i] - p.hold : lastTravel;
  });
  return { points: pts, firstStart: startList[0] };
}
const round = (a) => a.map((x) => Math.round(x * 1000) / 1000);

describe('starts', () => {
  it('各地点の開始時刻を返す', () => {
    const { points, firstStart } = make([1, 2, 4], [0.5, 0.5, 0.5]);
    expect(round(starts(points, firstStart))).toEqual([1, 2, 4]);
  });
});

describe('moveStart：動かした地点だけ時刻が変わり、前後はそのまま', () => {
  it('途中の地点を動かす', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    const r = moveStart(s.points, s.firstStart, 1, 1.5);
    expect(r.ok).toBe(true);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1.5, 2]);
    expect(s.points.map((p) => p.hold)).toEqual([0.2, 0.2, 0.2]);
  });
  it('1番の地点を動かしても2番以降は動かない', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    const r = moveStart(s.points, s.firstStart, 0, 0.5);
    expect(r.ok).toBe(true);
    expect(round(starts(s.points, r.firstStart))).toEqual([0.5, 1, 2]);
  });
  it('最後の地点はいくらでも後ろへ動かせる', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    const r = moveStart(s.points, s.firstStart, 2, 10);
    expect(r.ok).toBe(true);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1, 10]);
  });
  it('前の地点の停止時間に食い込むなら動かさず、入れられる範囲を返す', () => {
    const s = make([0, 1, 2], [0.5, 0.3, 0.2]);
    const r = moveStart(s.points, s.firstStart, 1, 0.4);
    expect(r).toMatchObject({ ok: false });
    expect(r.min).toBeCloseTo(0.5);
    expect(r.max).toBeCloseTo(1.7);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
  it('次の地点を追い越す（停止が収まらない）なら動かさない', () => {
    const s = make([0, 1, 2], [0.2, 0.3, 0.2]);
    expect(moveStart(s.points, s.firstStart, 1, 1.8).ok).toBe(false);
  });
  it('マイナスや数でない値は受け付けない', () => {
    const s = make([0, 1], [0.2, 0.2]);
    expect(moveStart(s.points, s.firstStart, 0, -1).ok).toBe(false);
    expect(moveStart(s.points, s.firstStart, 0, NaN).ok).toBe(false);
  });
});

describe('setHold / setTravel：次の地点の開始時刻は動かない', () => {
  it('停止時間を延ばすと移動時間が縮む', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    expect(setHold(s.points, 0, 0.6).ok).toBe(true);
    expect(s.points[0].travel).toBeCloseTo(0.4);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
  it('次の地点まで収まらない停止時間は受け付けない', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    const r = setHold(s.points, 0, 1.5);
    expect(r.ok).toBe(false);
    expect(r.max).toBeCloseTo(1);
    expect(s.points[0].hold).toBe(0.2);
  });
  it('最後の地点の停止時間は自由に変えられる', () => {
    const s = make([0, 1], [0.2, 0.2]);
    expect(setHold(s.points, 1, 5).ok).toBe(true);
    expect(s.points[1].hold).toBe(5);
  });
  it('移動時間を縮めると停止時間が延びる', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    expect(setTravel(s.points, 1, 0.3).ok).toBe(true);
    expect(s.points[1].hold).toBeCloseTo(0.7);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
  it('地点の間隔より長い移動時間は受け付けない', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    expect(setTravel(s.points, 1, 2).ok).toBe(false);
  });
});

describe('duplicateAfter：複製を次の地点とのあいだに入れ、他は動かさない', () => {
  it('途中の地点を複製すると、移動区間の真ん中に入る', () => {
    const s = make([0, 1, 2], [0.2, 0.2, 0.2]);
    s.points[0].z = 500;
    duplicateAfter(s.points, 0);
    expect(s.points).toHaveLength(4);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 0.6, 1, 2]);
    expect(s.points[1].z).toBe(500);
    expect(s.points[1].hold).toBeCloseTo(0.2);
  });
  it('停止時間が残りに収まらなければ縮める', () => {
    const s = make([0, 1], [0.8, 0.2]);
    duplicateAfter(s.points, 0);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 0.9, 1]);
    expect(s.points[1].hold).toBeCloseTo(0.1);
  });
  it('最後の地点を複製すると、移動時間のあとに足す', () => {
    const s = make([0, 1], [0.2, 0.3], 0.5);
    duplicateAfter(s.points, 1);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 1.8]);
  });
});

describe('swapShots：時刻はそのままでカメラの中身を入れ替える', () => {
  it('位置・拡大率・回転・緩急・カーブを入れ替え、停止・移動は残す', () => {
    const s = make([0, 1, 2], [0.2, 0.4, 0.2]);
    Object.assign(s.points[1], { x: 0.1, z: 500, r: 10, ease: 'cut', curve: 30 });
    swapShots(s.points, 0, 1);
    expect(s.points[0]).toMatchObject({ x: 0.1, z: 500, r: 10, ease: 'cut', curve: 30, hold: 0.2 });
    expect(s.points[1]).toMatchObject({ x: 0.5, z: 100, r: 0, ease: 'smooth', curve: 0, hold: 0.4 });
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
});

describe('quantize：曲の頭から、1拍単位でいちばん近い拍にそろえる', () => {
  const beat = 0.5;
  it('近い拍へ吸い付く（1番の地点も）', () => {
    const s = make([0.1, 1.2, 2.26], [0.2, 0.2, 0.2]);
    const fs = quantize(s.points, s.firstStart, beat);
    expect(round(starts(s.points, fs))).toEqual([0, 1, 2.5]);
    expect(s.points.map((p) => p.hold)).toEqual([0.2, 0.2, 0.2]);
  });
  it('同じ拍に吸い付くときは、順番を保って次の拍へずらす', () => {
    const s = make([0.9, 1.05, 1.2], [0.05, 0.05, 0.05]);
    const fs = quantize(s.points, s.firstStart, beat);
    expect(round(starts(s.points, fs))).toEqual([1, 1.5, 2]);
  });
  it('前の地点の停止時間に食い込むなら、入る拍まで後ろへ送る', () => {
    const s = make([0, 0.9], [1.2, 0.2]);
    const fs = quantize(s.points, s.firstStart, beat);
    expect(round(starts(s.points, fs))).toEqual([0, 1.5]);
  });
  it('最後の地点の移動時間は変えない', () => {
    const s = make([0.1, 1.2], [0.2, 0.2], 0.7);
    quantize(s.points, s.firstStart, beat);
    expect(s.points[1].travel).toBe(0.7);
  });
  it('地点が無ければ何もしない', () => {
    expect(quantize([], 3, beat)).toBe(3);
  });
});

describe('quantize：格子を時刻の一覧で渡す（検出した拍・1拍目の位置）', () => {
  it('一覧のいちばん近い時刻へ吸い付く', () => {
    const s = make([0.1, 1.2, 2.26], [0.2, 0.2, 0.2]);
    const fs = quantize(s.points, s.firstStart, [0, 0.4, 1, 1.7, 2.5]);
    expect(round(starts(s.points, fs))).toEqual([0, 1, 2.5]);
  });
  it('同じ時刻に吸い付くときは、順番を保って一覧の次の時刻へずらす', () => {
    const s = make([0.9, 1.05, 1.2], [0.05, 0.05, 0.05]);
    const fs = quantize(s.points, s.firstStart, [0, 1, 1.3, 2, 2.8]);
    expect(round(starts(s.points, fs))).toEqual([1, 1.3, 2]);
  });
});

describe('insertAt：格子を時刻の一覧で渡す', () => {
  const add = () => ({ ...point(), hold: 0.6, travel: 0.5 });
  it('地点が無ければ、いちばん近い格子の時刻を1番の開始時刻にする', () => {
    const r = insertAt([], 0, 2.4, add(), [0, 1.1, 2.3, 3.5]);
    expect(r.firstStart).toBeCloseTo(2.3);
  });
  it('地点のあいだなら、いちばん近い格子の時刻に入れる', () => {
    const s = make([0, 2.3], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 1, add(), [0, 1.1, 2.3, 3.5]);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1.1, 2.3]);
  });
});

describe('moveShot：一覧の行のドラッグで並べ替える', () => {
  const shots = (pts) => pts.map((p) => p.x);
  const three = () => {
    const s = make([0, 1, 2], [0.2, 0.3, 0.4]);
    s.points.forEach((p, i) => (p.x = [0.1, 0.5, 0.9][i]));
    return s;
  };
  it('1番を3番の位置へ動かすと、カメラの中身だけが 2・3・1 の順になる', () => {
    const s = three();
    moveShot(s.points, 0, 2);
    expect(shots(s.points)).toEqual([0.5, 0.9, 0.1]);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
    expect(s.points.map((p) => p.hold)).toEqual([0.2, 0.3, 0.4]);
  });
  it('3番を1番の位置へ動かすと 3・1・2 の順になる', () => {
    const s = three();
    moveShot(s.points, 2, 0);
    expect(shots(s.points)).toEqual([0.9, 0.1, 0.5]);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
  it('同じ位置なら何も変えない', () => {
    const s = three();
    moveShot(s.points, 1, 1);
    expect(shots(s.points)).toEqual([0.1, 0.5, 0.9]);
  });
});

describe('insertAt：再生位置 t に地点を入れる（他の地点の開始時刻は動かさない）', () => {
  const add = () => ({ ...point(), hold: 0.6, travel: 0.5 });

  it('地点が無ければ t を1番の開始時刻にする', () => {
    const pts = [];
    const r = insertAt(pts, 0, 2.5, add());
    expect(r).toMatchObject({ ok: true, index: 0, firstStart: 2.5 });
    expect(pts).toHaveLength(1);
  });
  it('最後の地点より後ろなら、最後の地点の移動時間を延ばして t に置く', () => {
    const s = make([0, 1], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 3, add());
    expect(r).toMatchObject({ ok: true, index: 2 });
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1, 3]);
    expect(s.points[1].hold).toBe(0.6);
  });
  it('地点のあいだなら、そのあいだに入れる（前後の地点の開始時刻はそのまま）', () => {
    const s = make([0, 2], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 1, add());
    expect(r.index).toBe(1);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1, 2]);
    // 入れた地点は次の地点までに収まるよう停止時間を縮める
    expect(s.points[1].hold + s.points[1].travel).toBeCloseTo(1);
  });
  it('前の地点の停止中に入れると、前の地点の停止時間を縮める', () => {
    const s = make([0, 2], [1, 0.6]);
    insertAt(s.points, s.firstStart, 0.4, add());
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 0.4, 2]);
    expect(s.points[0]).toMatchObject({ hold: 0.4, travel: 0 });
  });
  it('1番より前なら、新しい1番にする', () => {
    const s = make([2, 3], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 0.5, add());
    expect(r).toMatchObject({ index: 0, firstStart: 0.5 });
    expect(round(starts(s.points, r.firstStart))).toEqual([0.5, 2, 3]);
  });
  it('t に地点があり、それが最後なら、いつもどおり後ろに足す（停止＋移動のあと）', () => {
    const s = make([0, 1.1], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 1.1, add());
    expect(r.index).toBe(2);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1.1, 2.2]);
  });
  it('t に地点があり、途中なら、次の地点との移動区間の真ん中に入れる', () => {
    const s = make([0, 2], [0.6, 0.6]);
    const r = insertAt(s.points, s.firstStart, 0, add());
    expect(r.index).toBe(1);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1.3, 2]);
  });
  it('格子を渡すと、t をいちばん近い格子に吸い付ける', () => {
    const s = make([0, 2], [0.6, 0.6]);
    insertAt(s.points, s.firstStart, 1.2, add(), 0.5);
    expect(round(starts(s.points, s.firstStart))).toEqual([0, 1, 2]);
  });
  it('格子つきで最後に足すときは、前の地点の停止中に入らない格子へ置く', () => {
    const s = make([0, 1.2], [1.2, 0.6]);
    const r = insertAt(s.points, s.firstStart, 1.2, add(), 1);
    expect(round(starts(s.points, r.firstStart))).toEqual([0, 1.2, 2]);
  });
  it('1番の地点も格子に吸い付ける', () => {
    const pts = [];
    expect(insertAt(pts, 0, 0.4, add(), 0.5).firstStart).toBeCloseTo(0.5);
  });
  it('入れる場所が無い（同じ時刻に2つの地点が重なる）ときは入れない', () => {
    const s = make([0, 0.6], [0.6, 0.6]);
    s.points[0].travel = 0;
    const r = insertAt(s.points, s.firstStart, 0, add());
    expect(r.ok).toBe(false);
    expect(s.points).toHaveLength(2);
  });
});
