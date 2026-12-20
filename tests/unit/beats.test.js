import { describe, it, expect } from 'vitest';
import { alignFirst, beatList, gridTimes, nearestIndex, shiftFirst, shiftOrigin } from '../../js/core/beats.js';

const ts = (list) => list.map((b) => Math.round(b.t * 1000) / 1000);
const ns = (list) => list.map((b) => b.n);

describe('beatList：動画の 0〜end 秒の拍（時刻 t と、1拍目から数えた番号 n）', () => {
  it('BPM で刻む・1拍目 0 秒：今までどおり 0 秒から刻む', () => {
    const l = beatList({ mode: 'bpm', bpm: 120, origin: 0 }, 2.2);
    expect(ts(l)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(ns(l)).toEqual([0, 1, 2, 3, 4]);
  });

  it('BPM で刻む・1拍目 1.3 秒：1拍目より前にも 0 秒まで刻み、番号はマイナスになる', () => {
    const l = beatList({ mode: 'bpm', bpm: 120, origin: 1.3 }, 2.2);
    expect(ts(l)).toEqual([0.3, 0.8, 1.3, 1.8]);
    expect(ns(l)).toEqual([-2, -1, 0, 1]);
  });

  it('検出した拍：音源の時刻から開始位置を引き、端の拍の間隔で前後へ延ばす', () => {
    const l = beatList({ mode: 'detected', times: [2, 2.5, 3.1, 3.6], first: 1, offset: 0.5 }, 5);
    expect(ts(l)).toEqual([0, 0.5, 1, 1.5, 2, 2.6, 3.1, 3.6, 4.1, 4.6]);
    expect(ns(l)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
  });

  it('検出した最初の拍が動画の終わりより後ろでも、その前へ延ばした拍は出す', () => {
    const l = beatList({ mode: 'detected', times: [2, 2.5, 3], first: 0, offset: 0 }, 1);
    expect(ts(l)).toEqual([0, 0.5, 1]);
    expect(ns(l)).toEqual([-4, -3, -2]);
  });

  it('同じ時刻の拍が並んでいても止まらない（壊れたプロジェクトファイル）', () => {
    const l = beatList({ mode: 'detected', times: [1, 1, 2, 2], first: 0, offset: 0 }, 3);
    expect(l.length).toBeLessThan(100);
  });

  it('検出した拍が2つ未満なら、BPM で刻む', () => {
    const l = beatList({ mode: 'detected', times: [1], first: 0, offset: 0, bpm: 120, origin: 0 }, 1.2);
    expect(ts(l)).toEqual([0, 0.5, 1]);
  });
});

describe('gridTimes：クオンタイズの格子', () => {
  const l = beatList({ mode: 'bpm', bpm: 120, origin: 1.3 }, 3.4);
  it('4分音符は拍そのもの', () => {
    expect(gridTimes(l, 1).map((t) => Math.round(t * 1000) / 1000)).toEqual([0.3, 0.8, 1.3, 1.8, 2.3, 2.8, 3.3]);
  });
  it('8分音符は拍と拍のまん中も入る', () => {
    expect(gridTimes(l, 0.5).map((t) => Math.round(t * 1000) / 1000)).toEqual([
      0.3, 0.55, 0.8, 1.05, 1.3, 1.55, 1.8, 2.05, 2.3, 2.55, 2.8, 3.05, 3.3,
    ]);
  });
  it('2拍以上は、1拍目から数えて n 拍ごと（1拍目より前も数える）', () => {
    expect(gridTimes(l, 2).map((t) => Math.round(t * 1000) / 1000)).toEqual([0.3, 1.3, 2.3, 3.3]);
    expect(gridTimes(l, 4).map((t) => Math.round(t * 1000) / 1000)).toEqual([1.3, 3.3]);
  });
});

describe('nearestIndex', () => {
  it('t にいちばん近い時刻の番号を返す', () => {
    expect(nearestIndex([1, 2, 3], 2.4)).toBe(1);
    expect(nearestIndex([1, 2, 3], 2.6)).toBe(2);
    expect(nearestIndex([1, 2, 3], -5)).toBe(0);
    expect(nearestIndex([1, 2, 3], 99)).toBe(2);
  });
  it('一覧が空なら 0', () => {
    expect(nearestIndex([], 1)).toBe(0);
  });
});

describe('shiftFirst（検出した拍の1拍目を1拍ずらす）', () => {
  it('前へ・後ろへ1つずらす', () => {
    expect(shiftFirst(2, 10, -1)).toBe(1);
    expect(shiftFirst(2, 10, 1)).toBe(3);
  });
  it('最初の拍より前へは、代わりに3拍後ろへ（小節の頭は同じ所）', () => {
    expect(shiftFirst(0, 10, -1)).toBe(3);
  });
  it('最後の拍より後ろへは、代わりに3拍前へ', () => {
    expect(shiftFirst(9, 10, 1)).toBe(6);
  });
  it('拍が4つ未満でも範囲の外にしない', () => {
    expect(shiftFirst(0, 2, -1)).toBe(1);
    expect(shiftFirst(1, 2, 1)).toBe(0);
  });
});

describe('shiftOrigin（BPM で刻むときの1拍目を1拍ずらす）', () => {
  it('前へ・後ろへ1拍の長さずらす', () => {
    expect(shiftOrigin(1, 0.5, -1)).toBeCloseTo(0.5);
    expect(shiftOrigin(1, 0.5, 1)).toBeCloseTo(1.5);
  });
  it('0 秒より前へは、代わりに3拍後ろへ', () => {
    expect(shiftOrigin(0.2, 0.5, -1)).toBeCloseTo(1.7);
    expect(shiftOrigin(0, 0.5, -1)).toBeCloseTo(1.5);
  });
});

describe('alignFirst：検出し直したとき、それまでの1拍目 keep に合わせて1拍目を決める', () => {
  const times = [1, 1.5, 2, 2.5, 3];
  const round = (list) => list.map((t) => Math.round(t * 1000) / 1000);

  it('keep が検出した拍の近く（1/4 拍以内）なら、拍はそのままで、いちばん近い拍を1拍目にする', () => {
    const r = alignFirst(times, 1.6);
    expect(r.times).toEqual(times);
    expect(r.first).toBe(1);
  });

  it('keep が拍と拍のあいだ（1/4 拍より離れている）なら、拍の間隔はそのままで、keep に拍が来るよう全体をずらす', () => {
    const r = alignFirst(times, 1.75);
    expect(round(r.times)).toEqual([1.25, 1.75, 2.25, 2.75, 3.25]);
    expect(r.first).toBe(1);
  });

  it('keep が最初の拍より前でも、拍の間隔の格子で数えたずれの分だけずらす（何拍分も動かさない）', () => {
    const r = alignFirst(times, 0.27);
    expect(round(r.times)).toEqual([0.77, 1.27, 1.77, 2.27, 2.77]);
  });

  it('ずらして 0 秒より前になった拍は落とす', () => {
    const r = alignFirst([0.1, 0.5, 0.9, 1.3], 0.7);
    expect(round(r.times)).toEqual([0.3, 0.7, 1.1, 1.5]);
    expect(round(alignFirst([0.1, 0.5, 0.9, 1.3], 0.35).times)).toEqual([0.35, 0.75, 1.15]);
  });

  it('拍が無いときは、そのまま返す', () => {
    expect(alignFirst([], 1)).toEqual({ times: [], first: 0 });
  });
});
