import { it, expect } from 'vitest';
import { buildPeaks, peakAt } from '../../js/core/peaks.js';

it('区間ごとに全チャンネルの最大の振幅を取る', () => {
  const l = Float32Array.from([0.1, -0.5, 0.2, 0.0]),
    r = Float32Array.from([0.3, 0.1, -0.9, 0.4]);
  const buf = { numberOfChannels: 2, length: 4, getChannelData: (i) => [l, r][i] };
  expect(Array.from(buildPeaks(buf, 2))).toEqual([expect.closeTo(0.5), expect.closeTo(0.9)]);
});

it('長い曲でも、拡大して見たときに音の立ち上がりが本当の位置に出るよう、細かい区間（3ms ほど）で取る', () => {
  // 256 秒の曲。0.43 秒までは無音で、そこから鳴る
  const rate = 22050,
    x = new Float32Array(256 * rate);
  for (let i = Math.round(0.43 * rate); i < x.length; i++) x[i] = 0.8 * Math.sin(i / 3);
  const buf = { numberOfChannels: 1, length: x.length, sampleRate: rate, getChannelData: () => x },
    peaks = buildPeaks(buf);
  expect(peakAt(peaks, 256, 0.4, 0.425)).toBe(0);
  expect(peakAt(peaks, 256, 0.43, 0.44)).toBeGreaterThan(0.5);
});

it('peakAt は、時刻 from〜to にかかる区間の最大の振幅を返す（区間より狭くても、その区間の値）', () => {
  const peaks = Float32Array.from([0.1, 0.7, 0.3, 0.2]); // 4 秒を 1 秒ずつ
  expect(peakAt(peaks, 4, 0, 4)).toBeCloseTo(0.7);
  expect(peakAt(peaks, 4, 2.2, 3.5)).toBeCloseTo(0.3);
  expect(peakAt(peaks, 4, 2.2, 2.3)).toBeCloseTo(0.3);
  expect(peakAt(peaks, 4, 5, 6)).toBe(0);
});
