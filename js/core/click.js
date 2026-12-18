// BPM のクリック音の音色と大きさ（DOM に触れない）
// 音の山は 1 を超えられない（割れる）ので、100% を超えた分は「太さ（歪み）」と「響きの長さ」で大きく聞かせる

/**
 * 音量（0〜100%）から、音量の山 gain・歪みの強さ drive・減衰の長さ decay（秒）を決める。
 * 100% がいちばん大きい音（山は上限のまま、歪みで太く・響きを長く）。1/3（約 33%）までは山の高さだけで上げる
 */
export function clickShape(percent) {
  const v = Math.max(0, Math.min(3, (percent / 100) * 3)),
    over = Math.max(0, v - 1);
  return {
    gain: Math.min(v, 1) * 0.9,
    drive: 1 + over * 3,
    decay: Math.round(0.035 * (1 + over) * 10000) / 10000,
  };
}

/** 歪みの曲線（tanh。山の高さは 1 のまま、drive が大きいほど四角い波に近づいて音が太くなる） */
export function shaperCurve(drive, n = 1025) {
  const curve = new Float32Array(n),
    k = Math.tanh(drive);
  for (let i = 0; i < n; i++) curve[i] = Math.max(-1, Math.min(1, Math.tanh(drive * ((i / (n - 1)) * 2 - 1)) / k));
  return curve;
}
