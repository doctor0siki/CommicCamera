import { describe, it, expect } from 'vitest';
import { detectBeats } from '../../js/core/beattrack.js';
import { beatSamples, steadyBeats, rampBeats } from '../e2e/media.js';

const RATE = 22050;

/** 本当の拍のうち、±tol 秒以内に見つかった割合 */
const recall = (truth, found, tol = 0.02) =>
  truth.filter((t) => found.some((f) => Math.abs(f - t) <= tol)).length / truth.length;
/** 見つけた拍のうち、本当の拍に当たっている割合（倍の速さで取っていないか） */
const precision = (truth, found, tol = 0.02) =>
  found.filter((f) => truth.some((t) => Math.abs(f - t) <= tol)).length / found.length;

describe('detectBeats：音から拍の時刻を1つずつ見つける', () => {
  it('頭に 2.3 秒の無音がある BPM 128 の曲：無音を飛ばし、拍の 95% 以上を ±20ms で見つける', () => {
    const truth = steadyBeats(2.3, 128, 32),
      found = detectBeats(beatSamples(truth, 32, RATE), RATE);
    expect(found[0]).toBeCloseTo(2.3, 1);
    expect(Math.abs(found[0] - 2.3)).toBeLessThanOrEqual(0.02);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
    expect(precision(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('BPM が 120 から 130 へだんだん上がる曲でも、拍の 95% 以上を ±20ms で見つける', () => {
    const truth = rampBeats(1, 120, 130, 41),
      found = detectBeats(beatSamples(truth, 41, RATE), RATE);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
    expect(precision(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('拍と拍のまん中の小さな音（裏拍）を拍として取らない', () => {
    const truth = steadyBeats(0.5, 100, 20),
      found = detectBeats(beatSamples(truth, 20, RATE), RATE);
    const mean = (found.at(-1) - found[0]) / (found.length - 1);
    expect(mean).toBeCloseTo(60 / 100, 2);
  });

  it('テンポが一定の曲は、音の薄い区間があっても拍がずれていかない', () => {
    const truth = steadyBeats(1, 174.4, 150),
      found = detectBeats(beatSamples(truth, 150, RATE, { thin: [50, 100] }), RATE);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
    expect(precision(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('低い打音が2拍に1回の速い曲（174 BPM）でも、半分の速さで取らない', () => {
    const truth = steadyBeats(0.5, 174, 40),
      found = detectBeats(beatSamples(truth, 40, RATE, { half: true }), RATE);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('低い打音が 3+3+2 で鳴る曲（174 BPM）でも、2/3 の速さ（116 BPM・3連）で取らない', () => {
    // 2/3 の速さで取ると、拍の 2/3 が本当の拍から外れる。倍・半分の速さで迷うのは別のテストで見る
    const truth = steadyBeats(0.5, 174, 40),
      found = detectBeats(beatSamples(truth, 40, RATE, { tresillo: true }), RATE);
    expect(found.length).toBeGreaterThan(10);
    expect(precision(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('テンポが一定の曲は、途中に裏拍だけが鳴る区間（イントロからメロへの変わり目など）があっても、拍が裏拍へずれない', () => {
    // 拍を1つずつ追いかけると、裏拍だけの区間で裏拍に乗り移る。曲全体に合う一定の格子を選べば、ずれない
    const truth = steadyBeats(0.5, 140, 200),
      found = detectBeats(beatSamples(truth, 200, RATE, { offbeat: [[40, 52]] }), RATE);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
    expect(precision(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('BPM を指定すると、その速さで拍を取る（倍・半分の速さに直すとき）', () => {
    const truth = steadyBeats(1, 128, 30),
      samples = beatSamples(truth, 30, RATE),
      mean = (f) => (f.at(-1) - f[0]) / (f.length - 1);
    expect(mean(detectBeats(samples, RATE, { bpm: 64 }))).toBeCloseTo(60 / 64, 2);
    expect(mean(detectBeats(samples, RATE, { bpm: 256 }))).toBeCloseTo(60 / 256, 2);
  });

  it('イントロに打楽器が無い曲は、最初の音が鳴った所を1つ目の拍にする', () => {
    // 1 秒からパッド（伸ばした音）だけのイントロ、3 秒からドラム（BPM 120）
    const truth = steadyBeats(1, 120, 20),
      samples = beatSamples(
        truth.filter((t) => t >= 3),
        20,
        RATE,
      );
    for (let i = Math.round(1 * RATE); i < Math.round(3 * RATE); i++) {
      const u = i / RATE - 1;
      samples[i] += Math.sin(2 * Math.PI * 330 * u) * 0.2 * Math.min(1, u / 0.02);
    }
    const found = detectBeats(samples, RATE);
    expect(found[0]).toBeCloseTo(1, 1);
    expect(recall(truth, found)).toBeGreaterThanOrEqual(0.95);
  });

  it('時刻は小さい順に並ぶ', () => {
    const found = detectBeats(beatSamples(steadyBeats(1, 140, 15), 15, RATE), RATE);
    expect(found.length).toBeGreaterThan(2);
    for (let i = 1; i < found.length; i++) expect(found[i]).toBeGreaterThan(found[i - 1]);
  });

  it('音が無い・短すぎるときは何も返さない', () => {
    expect(detectBeats(new Float32Array(RATE * 10), RATE)).toEqual([]);
    expect(detectBeats(beatSamples(steadyBeats(0.1, 120, 1), 1, RATE), RATE)).toEqual([]);
  });
});
