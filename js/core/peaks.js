const PEAK_SAMPLES = 128; // 1区間の長さ（サンプル数。44.1kHz で約3ms）。拡大しても立ち上がりの位置がずれて見えない細かさ

/** 波形表示用に、音声を n 区間（初期値は PEAK_SAMPLES ごと）に分けて各区間の最大の振幅を取る */
export function buildPeaks(buffer, n = Math.max(1, Math.ceil(buffer.length / PEAK_SAMPLES))) {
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

/** 長さ duration 秒の音の peaks のうち、時刻 from〜to 秒にかかる区間の最大の振幅（範囲の外は 0） */
export function peakAt(peaks, duration, from, to) {
  const n = peaks.length;
  if (!n || !(duration > 0)) return 0;
  const a = Math.max(0, Math.floor((from / duration) * n)),
    b = Math.min(n - 1, Math.max(a, Math.ceil((to / duration) * n) - 1));
  let v = 0;
  for (let k = a; k <= b; k++) if (peaks[k] > v) v = peaks[k];
  return v;
}
