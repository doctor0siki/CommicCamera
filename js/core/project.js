// プロジェクトファイル（JSON）の作成と読み込み（DOM に触れない）
import { clamp, val } from './util.js';
import { easeNames, RATIOS, MAX_ZOOM, MAX_ROTATE } from './camera.js';

export const PROJECT_VERSION = 3;

/** 保存する中身を作る */
export function buildProject({ images, imageNames, points, firstStart, settings, audio }) {
  return {
    version: PROJECT_VERSION,
    images,
    imageNames,
    points,
    firstStart,
    bpm: settings.bpm,
    beats: settings.beats,
    beatOrigin: settings.beatOrigin,
    beatMode: settings.beatMode,
    beatTimes: settings.beatTimes,
    beatFirst: settings.beatFirst,
    quantize: settings.quantize,
    metro: settings.metro,
    metroVolume: settings.metroVolume,
    ratio: settings.ratio,
    audio: audio || null,
  };
}

/**
 * 読み込んだ JSON を確かめ、範囲外の値を直して返す。
 * 形が違えば例外を投げる
 */
export function parseProject(p) {
  const isImage = (d) => typeof d === 'string' && d.startsWith('data:image/');
  // 版 1・2 は画像が1枚（image）。版 3 から画像の一覧（images）
  const images = p && (p.version === 3 ? p.images : [1, 2].includes(p.version) ? [p.image] : null);
  if (!Array.isArray(images) || !images.length || !images.every(isImage) || !Array.isArray(p.points))
    throw new Error('invalid project');
  const points = p.points.map((q) => ({
    x: clamp(val(q.x, 0.5), 0, 1),
    y: clamp(val(q.y, 0.5), 0, 1),
    z: clamp(val(q.z, 100), 100, MAX_ZOOM),
    r: clamp(val(q.r), -MAX_ROTATE, MAX_ROTATE),
    hold: clamp(val(q.hold), 0, 120),
    travel: clamp(val(q.travel), 0, 3600),
    ease: Object.hasOwn(easeNames, q.ease) ? q.ease : 'smooth',
    zoomEase: Object.hasOwn(easeNames, q.zoomEase) ? q.zoomEase : 'same',
    rotationEase: Object.hasOwn(easeNames, q.rotationEase) ? q.rotationEase : 'same',
    curve: clamp(val(q.curve), -100, 100),
  }));
  // 検出した拍：数だけを、小さい順に。前の拍と 0.05 秒未満しか離れていないものは落とす（2つ未満なら BPM で刻む）
  const beatTimes = [];
  for (const t of (Array.isArray(p.beatTimes) ? p.beatTimes : [])
    .filter((t) => typeof t === 'number' && Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b))
    if (!beatTimes.length || t - beatTimes.at(-1) >= 0.05) beatTimes.push(t);
  return {
    images: [...images],
    // ファイル名は画面に出すだけ（無ければ「画像 n」）
    imageNames: images.map((_, i) => {
      const n = Array.isArray(p.imageNames) ? p.imageNames[i] : null;
      return typeof n === 'string' && n ? n.slice(0, 200) : `画像 ${i + 1}`;
    }),
    points,
    firstStart: clamp(val(p.firstStart), 0, 3600),
    bpm: clamp(val(p.bpm, 120), 20, 400),
    // クオンタイズの細かさ（拍の数）。古いファイルの「地点間隔」もそのまま細かさとして読む
    beats: [0.5, 1, 2, 4, 8, 16].includes(+p.beats) ? +p.beats : 1,
    beatOrigin: clamp(val(p.beatOrigin), 0, 3600),
    beatMode: p.beatMode === 'detected' && beatTimes.length >= 2 ? 'detected' : 'bpm',
    beatTimes,
    beatFirst: clamp(Math.round(val(p.beatFirst)), 0, Math.max(0, beatTimes.length - 1)),
    // 古いファイルの「拍の間隔で追加」（autoBeat）は、クオンタイズの ON / OFF として読む
    quantize: (p.quantize ?? p.autoBeat) !== false,
    metro: p.metro !== false,
    metroVolume: clamp(val(p.metroVolume, 80), 0, 100),
    // 動画の向き。項目が無い古いファイル・知らない向きは横 16:9
    ratio: Object.hasOwn(RATIOS, p.ratio) ? p.ratio : '16:9',
    // BGM は dataURL のときだけ読む（外部の URL を渡されてもブラウザに通信させない）
    audio:
      typeof p.audio?.data === 'string' && p.audio.data.startsWith('data:')
        ? {
            data: p.audio.data,
            name: p.audio.name,
            offset: val(p.audio.offset),
            volume: clamp(val(p.audio.volume, 100), 0, 100),
            match: p.audio.match !== false,
            include: p.audio.include !== false,
          }
        : null,
  };
}
