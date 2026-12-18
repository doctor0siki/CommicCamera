import { describe, it, expect } from 'vitest';
import { clickShape, shaperCurve } from '../../js/core/click.js';

/** クリック音1回ぶんを、アプリと同じ作り（三角波 → 音量の山と減衰 → 歪み）で数値に起こし、エネルギーと山の高さを返す */
function simulate(percent, rate = 48000) {
  const s = clickShape(percent),
    curve = shaperCurve(s.drive, 1025),
    shape = (x) => curve[Math.round(((x + 1) / 2) * (curve.length - 1))];
  let energy = 0,
    peak = 0;
  const n = Math.round((s.decay + 0.01) * rate);
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      tri = 1 - 4 * Math.abs(((t * 980 + 0.25) % 1) - 0.5),
      env = !s.gain
        ? 0
        : t < 0.002
          ? (s.gain * t) / 0.002
          : s.gain * Math.pow(0.0001 / s.gain, Math.min(1, (t - 0.002) / (s.decay - 0.002))),
      y = shape(Math.max(-1, Math.min(1, tri * env)));
    energy += y * y;
    peak = Math.max(peak, Math.abs(y));
  }
  return { energy, peak };
}

describe('clickShape：クリック音の音量（0〜300%）', () => {
  it('音量を上げるほど音のエネルギーが増え、300% は 100% の 2 倍を超える', () => {
    const e = [25, 50, 100, 200, 300].map((v) => simulate(v).energy);
    for (let i = 1; i < e.length; i++) expect(e[i]).toBeGreaterThan(e[i - 1]);
    expect(e[4]).toBeGreaterThan(e[2] * 2);
  });
  it('どの音量でも山は 1 を超えない（割れない）', () => {
    for (const v of [0, 50, 100, 200, 300]) expect(simulate(v).peak).toBeLessThanOrEqual(1);
  });
  it('0% は鳴らさない', () => {
    expect(clickShape(0).gain).toBe(0);
  });
});
