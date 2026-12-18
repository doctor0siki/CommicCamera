import { it, expect } from 'vitest';
import { buildPeaks } from '../../js/core/peaks.js';

it('区間ごとに全チャンネルの最大の振幅を取る', () => {
  const l = Float32Array.from([0.1, -0.5, 0.2, 0.0]),
    r = Float32Array.from([0.3, 0.1, -0.9, 0.4]);
  const buf = { numberOfChannels: 2, length: 4, getChannelData: (i) => [l, r][i] };
  expect(Array.from(buildPeaks(buf, 2))).toEqual([expect.closeTo(0.5), expect.closeTo(0.9)]);
});
