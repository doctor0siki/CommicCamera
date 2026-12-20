import { describe, it, expect } from 'vitest';
import {
  point,
  easing,
  transition,
  camera,
  startTime,
  cameraTotal,
  cameraAt,
  frameOf,
  outputSize,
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
  it('中心は置いた位置のまま（押し戻さない）。枠は画像の外へはみ出せる', () => {
    const c = camera(point(0.1, 0.9, 100), W, H);
    expect(c).toMatchObject({ x: 0.1, y: 0.9, scale: 1, rad: 0 });
  });
  it('拡大していても、画像の端に置ける', () => {
    const c = camera(point(0, 1, 200), W, H);
    expect(c).toMatchObject({ x: 0, y: 1, scale: 2 });
  });
  it('角度をつけても、画像の端に置ける', () => {
    const c = camera({ ...point(0, 1, 200), r: 20 }, W, H);
    expect(c.x).toBe(0);
    expect(c.y).toBe(1);
    expect(c.rad).toBeCloseTo((20 * Math.PI) / 180);
  });
  it('中心は画像の中（0〜1）に収める', () => {
    const c = camera(point(-0.5, 1.5, 200), W, H);
    expect(c).toMatchObject({ x: 0, y: 1 });
  });
});

describe('動画の向き', () => {
  it('横 16:9 は 1280×720、縦 9:16 は 720×1280 を基準にする', () => {
    expect(frameOf('16:9')).toEqual({ w: 1280, h: 720 });
    expect(frameOf('9:16')).toEqual({ w: 720, h: 1280 });
  });
  it('知らない向きは横 16:9 にする', () => expect(frameOf('4:3')).toEqual({ w: 1280, h: 720 }));
  it('縦 9:16 でも拡大率 100% は1枚目の画像全体がちょうど枠に収まる大きさ', () => {
    // 横長の画像 320×180 は、幅 720 に合わせる（720 / 320 = 2.25 倍）
    expect(camera(point(0.5, 0.5, 100), 320, 180, 320, 180, frameOf('9:16')).scale).toBeCloseTo(2.25);
    // 縦長の画像 320×1280 は、高さ 1280 に合わせる（1 倍）。拡大率 200% なら 2 倍
    expect(camera(point(0.5, 0.5, 200), 320, 1280, 320, 1280, frameOf('9:16')).scale).toBeCloseTo(2);
  });
  it('書き出す大きさは、解像度の値（横の幅）と同じ倍率で縦長にする', () => {
    expect(outputSize('16:9', 1920)).toEqual({ w: 1920, h: 1080 });
    expect(outputSize('9:16', 1920)).toEqual({ w: 1080, h: 1920 });
    expect(outputSize('9:16', 3840)).toEqual({ w: 2160, h: 3840 });
  });
  it('向きを指定しないときは横 16:9', () => {
    expect(camera(point(0.5, 0.5, 100), 320, 180).scale).toBeCloseTo(4);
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

describe('camera：拡大率の基準', () => {
  it('基準の大きさを渡すと、拡大率はその大きさで決まる（画像を右に足しても見え方が変わらない）', () => {
    const one = camera(point(0.5, 0.5, 350), W, H);
    const wide = camera(point(0.25, 0.5, 350), W * 2, H, W, H);
    expect(wide.scale).toBeCloseTo(one.scale);
  });
});
