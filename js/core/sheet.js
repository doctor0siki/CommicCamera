// 複数の画像を1枚目の高さにそろえて右へつないだ「1枚の大きな絵」（DOM に触れない）

/**
 * 画像の大きさ（{w, h} の一覧）から、つないだ絵の大きさと各画像の位置を出す。
 * 高さは1枚目に合わせ、2枚目以降は縦横比を保って縮める・伸ばす
 */
export function layoutSheet(sizes) {
  const height = sizes[0].h;
  let x = 0;
  const parts = sizes.map(({ w, h }) => {
    const part = { x, w: (w * height) / h };
    x += part.w;
    return part;
  });
  return { width: x, height, parts };
}

/** つないだ絵の横の位置 px（画素）が何枚目の画像の上か */
function partAt(layout, px) {
  const i = layout.parts.findIndex((p) => px < p.x + p.w);
  return i < 0 ? layout.parts.length - 1 : i;
}

/**
 * 画像を足す・差し替える・外すとき、地点が同じ絵の同じ所に残るよう x を付け替える。
 * map[i] は元の i 枚目が新しく何枚目になるか（-1 = 外した）。
 * 外した画像の上の地点は、前に残る画像の右端（無ければ後ろに残る画像の左端）へ寄せる
 */
export function remapPoints(points, from, to, map) {
  return points.map((p) => {
    const i = partAt(from, p.x * from.width),
      part = from.parts[i],
      u = part.w ? (p.x * from.width - part.x) / part.w : 0;
    let x;
    if (map[i] >= 0) {
      const q = to.parts[map[i]];
      x = (q.x + u * q.w) / to.width;
    } else {
      const before = map.slice(0, i).filter((k) => k >= 0),
        after = map.slice(i + 1).filter((k) => k >= 0);
      if (before.length) {
        const q = to.parts[Math.max(...before)];
        x = (q.x + q.w) / to.width;
      } else {
        x = to.parts[Math.min(...after)].x / to.width;
      }
    }
    return { ...p, x: Math.min(Math.max(x, 0), 1) };
  });
}
