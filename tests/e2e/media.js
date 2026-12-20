// テスト用の画像（PNG）と音声（WAV）をその場で作る。素材ファイルはリポジトリに置かない
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** 横 w・縦 h のグラデーション画像（RGB の PNG） */
export function makePng(w = 320, h = 180) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 3;
      raw[i] = Math.round((x / w) * 255);
      raw[i + 1] = Math.round((y / h) * 255);
      raw[i + 2] = (x >> 4) % 2 === (y >> 4) % 2 ? 200 : 60;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** seconds 秒の 440Hz のモノラル WAV（16bit・22050Hz） */
export function makeWav(seconds = 2, rate = 22050) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), 44 + i * 2);
  }
  return buf;
}

/**
 * 拍の時刻 beats（秒）に低い打音、拍と拍のまん中に小さなハイハットを鳴らす音（モノラル）。
 * 最初の拍から後ろは、ずっと鳴り続ける低い音（立ち上がりの無い音）を重ねる。拍の検出のテストに使う
 */
export function beatSamples(
  beats,
  seconds,
  rate = 22050,
  { thin = null, half = false, tresillo = false, offbeat = [] } = {},
) {
  // thin = [from, to]：その区間は音を薄くする（4拍に1回だけ小さく打ち、ハイハットも鳴らさない）
  // half = true：低い打音は2拍に1回だけ（間の拍は軽い音だけ）。倍と半分の速さで迷いやすい曲
  // tresillo = true：1小節（4拍＝8分音符8つ）の低い打音を 3+3+2 で打つ（8分音符の 0・3・6 番目）。
  //   打音が 8分音符3つごとに並ぶので、2/3 の速さ（3連）と迷いやすい曲
  // offbeat = [[from, to], …]：その区間は低い打音を止め、拍と拍のまん中（裏拍）に強めの音だけを鳴らす。
  //   拍を追いかけると、そこで裏拍に乗り移りやすい
  const out = new Float32Array(Math.round(seconds * rate));
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  const put = (t, len, f) => {
    const from = Math.round(t * rate);
    for (let i = 0; i < len * rate && from + i < out.length; i++) out[from + i] += f(i / rate);
  };
  const kick = (u) => Math.sin(2 * Math.PI * (55 + 100 * Math.exp(-u * 30)) * u) * Math.exp(-u * 12);
  if (tresillo) {
    beats.forEach((t, k) => {
      const next = beats[k + 1] ?? t + (t - beats[k - 1]),
        eighths = [t, (t + next) / 2];
      eighths.forEach((u0, j) => {
        const i = (k % 4) * 2 + j;
        if ([0, 3, 6].includes(i)) put(u0, 0.2, (u) => kick(u) * 0.7);
        if (i === 2 || i === 6) put(u0, 0.08, (u) => noise() * Math.exp(-u * 40) * 0.5);
        put(u0, 0.03, (u) => noise() * Math.exp(-u * 90) * 0.12);
      });
    });
    for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
    return out;
  }
  beats.forEach((t, k) => {
    if (offbeat.some(([a, b]) => t >= a && t < b)) {
      if (k < beats.length - 1) put((t + beats[k + 1]) / 2, 0.1, (u) => noise() * Math.exp(-u * 40) * 0.5);
      return;
    }
    const quiet = thin && t >= thin[0] && t < thin[1];
    if (quiet && k % 4) return;
    if (half && k % 2) put(t, 0.04, (u) => noise() * Math.exp(-u * 70) * 0.3);
    else put(t, 0.2, (u) => kick(u) * (quiet ? 0.25 : k % 4 ? 0.55 : 0.7));
    if (!quiet && k < beats.length - 1) put((t + beats[k + 1]) / 2, 0.05, (u) => noise() * Math.exp(-u * 80) * 0.12);
  });
  if (beats.length) put(beats[0], seconds - beats[0], (u) => Math.sin(2 * Math.PI * 110 * u) * 0.08);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

/** 一定の BPM の拍の時刻：start 秒から seconds 秒まで */
export function steadyBeats(start, bpm, seconds) {
  const out = [];
  for (let t = start; t < seconds - 0.25; t += 60 / bpm) out.push(t);
  return out;
}

/** BPM が from から to へ、start 秒から seconds 秒にかけてまっすぐ上がっていく拍の時刻 */
export function rampBeats(start, from, to, seconds) {
  const out = [];
  for (let t = start; t < seconds - 0.25; t += 60 / (from + ((to - from) * (t - start)) / (seconds - start)))
    out.push(t);
  return out;
}

/** 頭に silence 秒の無音があり、そのあと bpm で刻む seconds 秒の WAV（16bit・22050Hz） */
export function makeBeatWav(silence = 2.3, bpm = 128, seconds = 12, rate = 22050) {
  const s = beatSamples(steadyBeats(silence, bpm, seconds), seconds, rate),
    buf = Buffer.alloc(44 + s.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + s.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(s.length * 2, 40);
  s.forEach((v, i) => buf.writeInt16LE(Math.round(v * 30000), 44 + i * 2));
  return buf;
}
