/** 波形表示用に、音声を n 区間に分けて各区間の最大の振幅を取る */
export function buildPeaks(buffer, n = 4096) {
  const arr = new Float32Array(n),
    channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i * buffer.length) / n),
      to = Math.min(buffer.length, Math.max(from + 1, Math.floor(((i + 1) * buffer.length) / n)));
    let v = 0;
    for (let j = from; j < to; j++) for (const c of channels) v = Math.max(v, Math.abs(c[j]));
    arr[i] = v;
  }
  return arr;
}
