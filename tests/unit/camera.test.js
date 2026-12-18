import { describe, it, expect } from 'vitest';
import {
  point,
  easing,
  transition,
  camera,
  startTime,
  cameraTotal,
  cameraAt,
  fitBeat,
  W,
  H,
} from '../../js/core/camera.js';

describe('easing', () => {
  it.each(['smooth', 'linear', 'in', 'out', 'snap'])('%s は 0 で 0、1 で 1', (e) => {
    expect(easing(0, e)).toBeCloseTo(0);
    expect(easing(1, e)).toBeCloseTo(1);
  });
  it('linear はそのまま', () => expect(easing(0.3, 'linear')).toBeCloseTo(0.3));
  it('in は加速（真ん中で 0.25）', () => expect(easing(0.5, 'in')).toBeCloseTo(0.25));
  it('out は減速（真ん中で 0.75）', () => expect(easing(0.5, 'out')).toBeCloseTo(0.75));
  it('smooth は真ん中で 0.5', () => expect(easing(0.5, 'smooth')).toBeCloseTo(0.5));
  it('cut は最後まで動かず、1 で切り替わる', () => {
    expect(easing(0.99, 'cut')).toBe(0);
    expect(easing(1, 'cut')).toBe(1);
  });
});

describe('transition', () => {
  const p = { ...point(0.2, 0.4, 100), ease: 'linear' };
  const q = { ...point(0.6, 0.8, 400), r: 20 };
  it('端では元の地点・次の地点になる', () => {
    expect(transition(p, q, 0)).toMatchObject({ x: 0.2, y: 0.4, z: 100, r: 0 });
    const end = transition(p, q, 1);
    expect(end.x).toBeCloseTo(0.6);
    expect(end.y).toBeCloseTo(0.8);
    expect(end.z).toBeCloseTo(400);
    expect(end.r).toBeCloseTo(20);
  });
  it('拡大率は比率で補間する（100% → 400% の真ん中は 200%）', () => {
    expect(transition(p, q, 0.5).z).toBeCloseTo(200);
  });
  it('ズームだけ別の緩急にできる', () => {
    const t = transition({ ...p, zoomEase: 'cut' }, q, 0.5);
    expect(t.x).toBeCloseTo(0.4);
    expect(t.z).toBeCloseTo(100);
  });
  it('カーブを付けると経路が横にふくらむ', () => {
    const straight = transition(p, q, 0.5),
      curved = transition({ ...p, curve: 100 }, q, 0.5);
    expect(curved.x).not.toBeCloseTo(straight.x);
  });
  it('t は 0〜1 に収める', () => {
    expect(transition(p, q, 2).x).toBeCloseTo(0.6);
  });
});

describe('camera', () => {
  it('100% なら画像全体が収まり、中心に固定される', () => {
    const c = camera(point(0.1, 0.9, 100), W, H);
    expect(c).toMatchObject({ x: 0.5, y: 0.5, scale: 1, rad: 0 });
  });
  it('拡大すると、画像の外が映らない範囲に中心を収める', () => {
    const c = camera(point(0, 1, 200), W, H);
    expect(c.x).toBeCloseTo(0.25);
    expect(c.y).toBeCloseTo(0.75);
  });
  it('角度をつけても中心の制限は角度0と同じ（回転した枠は画像の外へはみ出せる）', () => {
    const p = { ...point(0, 1, 200), r: 20 };
    const c = camera(p, W, H);
    expect(c.x).toBeCloseTo(0.25);
    expect(c.y).toBeCloseTo(0.75);
    expect(c.rad).toBeCloseTo((20 * Math.PI) / 180);
  });
  it('角度をつけても 100% なら中心に固定される', () => {
    const c = camera({ ...point(0.1, 0.9, 100), r: -15 }, W, H);
    expect(c).toMatchObject({ x: 0.5, y: 0.5 });
  });
});

describe('時刻の計算', () => {
  const pts = [
    { ...point(), hold: 1, travel: 2 },
    { ...point(), hold: 0.5, travel: 1 },
    { ...point(), hold: 3, travel: 9 },
  ];
  it('開始時刻は1番の開始＋前の地点の停止と移動の合計', () => {
    expect([0, 1, 2].map((i) => startTime(pts, 10, i))).toEqual([10, 13, 14.5]);
  });
  it('経路の長さに最後の地点の移動時間は入らない', () => {
    expect(cameraTotal(pts, 10)).toBe(17.5);
    expect(cameraTotal([], 10)).toBe(0);
  });
  it('停止中はその地点、移動中は補間、最後は最後の地点', () => {
    expect(cameraAt(pts, 0, 0.5)).toBe(pts[0]);
    expect(cameraAt(pts, 0, 2)).not.toBe(pts[0]);
    expect(cameraAt(pts, 0, 100)).toBe(pts[2]);
    expect(cameraAt([], 0, 1)).toMatchObject(point());
  });
});

describe('fitBeat', () => {
  it('停止と移動の比率を保って、合計を拍の間隔にする', () => {
    const p = { ...point(), hold: 0.6, travel: 0.2 };
    fitBeat(p, 0.4);
    expect(p.hold).toBeCloseTo(0.3);
    expect(p.travel).toBeCloseTo(0.1);
  });
  it('合計が 0 なら全部を移動時間にする', () => {
    const p = { ...point(), hold: 0, travel: 0 };
    fitBeat(p, 0.5);
    expect(p).toMatchObject({ hold: 0, travel: 0.5 });
  });
});
