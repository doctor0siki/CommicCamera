import { describe, it, expect } from 'vitest';
import { ZOOMS, zoomStep, viewOf, keepAt, follow } from '../../js/core/view.js';

describe('zoomStep（倍率を1段変える）', () => {
  it('1・2・4・8・16・32 倍を順に進む', () => {
    expect(ZOOMS).toEqual([1, 2, 4, 8, 16, 32]);
    expect(zoomStep(1, 1)).toBe(2);
    expect(zoomStep(8, -1)).toBe(4);
  });
  it('32 倍より大きく、1 倍より小さくはならない', () => {
    expect(zoomStep(32, 1)).toBe(32);
    expect(zoomStep(1, -1)).toBe(1);
  });
  it('段に無い値は、近い段から進める', () => {
    expect(zoomStep(3, 1)).toBe(4);
    expect(zoomStep(3, -1)).toBe(2);
  });
});

describe('viewOf（見えている範囲）', () => {
  it('1 倍は動画全体', () => {
    expect(viewOf(20, 1, 5)).toEqual({ from: 0, span: 20 });
  });
  it('4 倍は動画の 1/4 の長さ', () => {
    expect(viewOf(20, 4, 5)).toEqual({ from: 5, span: 5 });
  });
  it('0 秒より前・終わりより後ろへは出ない', () => {
    expect(viewOf(20, 4, -3).from).toBe(0);
    expect(viewOf(20, 4, 18).from).toBe(15);
  });
  it('動画の長さが 0 なら範囲も 0', () => {
    expect(viewOf(0, 4, 3)).toEqual({ from: 0, span: 0 });
  });
});

describe('keepAt（時刻 t を範囲の決まった割合の所に置く始まり）', () => {
  it('真ん中に置く', () => {
    expect(keepAt(10, 0.5, 20, 4)).toBeCloseTo(7.5);
  });
  it('範囲の外へ出るときは端に寄せる', () => {
    expect(keepAt(1, 0.5, 20, 4)).toBe(0);
    expect(keepAt(19.5, 0.5, 20, 4)).toBe(15);
  });
});

describe('follow（再生位置を見える範囲に保つ）', () => {
  it('範囲の中なら動かさない', () => {
    expect(follow({ from: 5, span: 5 }, 7, 20)).toBe(5);
  });
  it('範囲の後ろへ出たら、再生位置が左の端の近くに来るよう送る', () => {
    const from = follow({ from: 5, span: 5 }, 10.2, 20);
    expect(from).toBeLessThanOrEqual(10.2);
    expect(from).toBeGreaterThan(10.2 - 1);
  });
  it('範囲の前へ出たときも送る', () => {
    const from = follow({ from: 5, span: 5 }, 2, 20);
    expect(from).toBeLessThanOrEqual(2);
    expect(2 - from).toBeLessThan(5);
  });
  it('終わりの近くでは、終わりより後ろへ出ない', () => {
    expect(follow({ from: 5, span: 5 }, 19, 20)).toBe(15);
  });
});
