import { describe, it, expect } from 'vitest';
import { layoutSheet, remapPoints } from '../../js/core/sheet.js';

describe('layoutSheet：画像を1枚目の高さにそろえて右へつなぐ', () => {
  it('1枚ならそのまま', () => {
    expect(layoutSheet([{ w: 320, h: 180 }])).toEqual({
      width: 320,
      height: 180,
      parts: [{ x: 0, w: 320 }],
    });
  });
  it('高さの違う画像は1枚目の高さに合わせて縮め、右どなりに置く', () => {
    const l = layoutSheet([
      { w: 320, h: 180 },
      { w: 1280, h: 360 },
    ]);
    expect(l).toEqual({
      width: 960,
      height: 180,
      parts: [
        { x: 0, w: 320 },
        { x: 320, w: 640 },
      ],
    });
  });
});

describe('remapPoints：画像を足す・差し替える・消すとき、地点を同じ絵の同じ場所に残す', () => {
  const one = layoutSheet([{ w: 320, h: 180 }]);
  const two = layoutSheet([
    { w: 320, h: 180 },
    { w: 320, h: 180 },
  ]);
  it('右に足すと、1枚目の上の地点は全体の中で左へ寄る', () => {
    const [p] = remapPoints([{ x: 0.5, y: 0.3 }], one, two, [0]);
    expect(p).toEqual({ x: 0.25, y: 0.3 });
  });
  it('2枚目を幅の違う画像に差し替えても、2枚目の上の地点は2枚目の同じ所に残る', () => {
    const wide = layoutSheet([
      { w: 320, h: 180 },
      { w: 640, h: 180 },
    ]);
    // 2枚目の真ん中（全体の 75%）→ 差し替え後も2枚目の真ん中（(320 + 320) / 960）
    const [p] = remapPoints([{ x: 0.75, y: 0.5 }], two, wide, [0, 1]);
    expect(p.x).toBeCloseTo(640 / 960);
    expect(p.y).toBe(0.5);
  });
  it('消した画像の上の地点は、となりの画像の端へ寄せる', () => {
    const [a, b] = remapPoints(
      [
        { x: 0.75, y: 0.5 },
        { x: 0.25, y: 0.5 },
      ],
      two,
      one,
      [0, -1],
    );
    expect(a).toEqual({ x: 1, y: 0.5 });
    expect(b).toEqual({ x: 0.5, y: 0.5 });
  });
  it('1枚目を消すと、2枚目の上の地点は新しい1枚目の同じ所へ、1枚目の上の地点はその左端へ', () => {
    const [a, b] = remapPoints(
      [
        { x: 0.75, y: 0.5 },
        { x: 0.25, y: 0.5 },
      ],
      two,
      one,
      [-1, 0],
    );
    expect(a).toEqual({ x: 0.5, y: 0.5 });
    expect(b).toEqual({ x: 0, y: 0.5 });
  });
  it('ほかの値（拡大率など）はそのまま', () => {
    const [p] = remapPoints([{ x: 0.5, y: 0.5, z: 350, hold: 1 }], one, two, [0]);
    expect(p).toMatchObject({ z: 350, hold: 1 });
  });
});
