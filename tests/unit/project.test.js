import { describe, it, expect } from 'vitest';
import { buildProject, parseProject } from '../../js/core/project.js';
import { point } from '../../js/core/camera.js';

const settings = { bpm: 120, beats: 0.5, quantize: false, metro: false, metroVolume: 30 };

describe('buildProject / parseProject', () => {
  it('保存した中身をそのまま読み戻せる', () => {
    const points = [point(0.1, 0.2, 300), { ...point(0.5, 0.5, 100), ease: 'cut', curve: -40 }];
    const images = ['data:image/png;base64,AAA', 'data:image/png;base64,BBB'];
    const imageNames = ['page1.png', 'page2.jpg'];
    const saved = buildProject({ images, imageNames, points, firstStart: 1.5, settings });
    expect(saved).toMatchObject({ version: 3, images, imageNames, audio: null });
    const loaded = parseProject(JSON.parse(JSON.stringify(saved)));
    expect(loaded.images).toEqual(images);
    expect(loaded.imageNames).toEqual(imageNames);
    expect(loaded.points).toEqual(points);
    expect(loaded).toMatchObject({ firstStart: 1.5, ...settings, audio: null });
  });

  it('範囲外の値は範囲内に直し、知らない緩急は既定に戻す', () => {
    const p = parseProject({
      version: 1,
      image: 'data:image/png;base64,AAA',
      points: [{ x: 2, y: -1, z: 5000, r: 900, hold: -1, travel: 99999, ease: 'wobble', curve: 300 }],
      bpm: 9999,
      beats: 3,
    });
    expect(p.points[0]).toEqual({
      x: 1,
      y: 0,
      z: 3000,
      r: 360,
      hold: 0,
      travel: 3600,
      ease: 'smooth',
      zoomEase: 'same',
      rotationEase: 'same',
      curve: 100,
    });
    expect(p).toMatchObject({ bpm: 400, beats: 1, quantize: true, metroVolume: 80 });
  });

  it('回転は ±360° まで読む', () => {
    const p = parseProject({
      version: 3,
      images: ['data:image/png;base64,AAA'],
      points: [
        { ...point(), r: 360 },
        { ...point(), r: -200 },
      ],
    });
    expect(p.points.map((q) => q.r)).toEqual([360, -200]);
  });
  it('拡大率は 3000% まで読む', () => {
    const p = parseProject({ version: 3, images: ['data:image/png;base64,AAA'], points: [point(0.5, 0.5, 3000)] });
    expect(p.points[0].z).toBe(3000);
  });
  it('クオンタイズの細かさは 8分音符（0.5拍）〜4小節（16拍）を受け付ける', () => {
    const base = { version: 2, image: 'data:image/png;base64,A', points: [] };
    for (const beats of [0.5, 1, 2, 4, 8, 16]) expect(parseProject({ ...base, beats }).beats).toBe(beats);
  });

  it('古いファイルの「拍の間隔で追加」はクオンタイズの ON / OFF として読む', () => {
    const base = { version: 2, image: 'data:image/png;base64,A', points: [] };
    expect(parseProject({ ...base, autoBeat: false }).quantize).toBe(false);
    expect(parseProject({ ...base, autoBeat: true }).quantize).toBe(true);
  });

  it('BPM が無いときは 120 にする', () => {
    expect(parseProject({ version: 2, image: 'data:image/png;base64,A', points: [] }).bpm).toBe(120);
  });

  it('クリック音量は 100% まで（超えたら 100%）、無ければ 80%', () => {
    const base = { version: 3, images: ['data:image/png;base64,A'], points: [] };
    expect(parseProject({ ...base, metroVolume: 60 }).metroVolume).toBe(60);
    expect(parseProject({ ...base, metroVolume: 250 }).metroVolume).toBe(100);
    expect(parseProject(base).metroVolume).toBe(80);
  });

  it.each([
    ['版が違う', { version: 4, images: ['data:image/png;base64,A'], points: [] }],
    ['画像が1枚も無い', { version: 3, images: [], points: [] }],
    ['画像の一覧に dataURL でないものがある', { version: 3, images: ['data:image/png;base64,A', 'x.png'], points: [] }],
    ['画像が dataURL でない', { version: 2, image: 'https://example.com/a.png', points: [] }],
    ['地点が配列でない', { version: 2, image: 'data:image/png;base64,A', points: {} }],
    ['中身が無い', null],
  ])('%s ものは読み込まない', (_, json) => {
    expect(() => parseProject(json)).toThrow();
  });

  it('版 1・2 の1枚の画像は、画像の一覧（1枚）として読む', () => {
    const p = parseProject({ version: 2, image: 'data:image/png;base64,A', points: [] });
    expect(p.images).toEqual(['data:image/png;base64,A']);
    expect(p.imageNames).toEqual(['画像 1']);
  });

  it('ファイル名が無い・文字列でないときは「画像 n」、長すぎる名前は 200 文字で切る', () => {
    const images = ['data:image/png;base64,A', 'data:image/png;base64,B', 'data:image/png;base64,C'];
    const p = parseProject({ version: 3, images, imageNames: ['x'.repeat(300), 5], points: [] });
    expect(p.imageNames).toEqual(['x'.repeat(200), '画像 2', '画像 3']);
  });

  it('BGM の設定を読む', () => {
    const p = parseProject({
      version: 2,
      image: 'data:image/png;base64,A',
      points: [],
      audio: { data: 'data:audio/wav;base64,A', name: 'a.wav', offset: 1.2, volume: 150, match: false },
    });
    expect(p.audio).toEqual({
      data: 'data:audio/wav;base64,A',
      name: 'a.wav',
      offset: 1.2,
      volume: 100,
      match: false,
      include: true,
    });
  });

  it('BGM が dataURL でなければ（外部の URL など）読み込まない', () => {
    const p = parseProject({
      version: 2,
      image: 'data:image/png;base64,A',
      points: [],
      audio: { data: 'https://example.com/track.mp3', name: 'x' },
    });
    expect(p.audio).toBeNull();
  });
});

describe('動画の向き', () => {
  const base = { images: ['data:image/png;base64,AAA'], imageNames: ['a.png'], points: [], firstStart: 0 };
  it('保存した向きをそのまま読み戻せる', () => {
    const saved = buildProject({ ...base, settings: { ...settings, ratio: '9:16' } });
    expect(saved.ratio).toBe('9:16');
    expect(parseProject(JSON.parse(JSON.stringify(saved))).ratio).toBe('9:16');
  });
  it('向きの項目が無い古いファイル・知らない向きは横 16:9 として読む', () => {
    expect(parseProject({ version: 3, images: base.images, points: [] }).ratio).toBe('16:9');
    expect(parseProject({ version: 3, images: base.images, points: [], ratio: '1:1' }).ratio).toBe('16:9');
  });
});

describe('拍の刻み方（1拍目の位置・検出した拍）', () => {
  const base = { images: ['data:image/png;base64,AAA'], imageNames: ['a.png'], points: [], firstStart: 0 };
  it('保存した1拍目の位置・検出した拍をそのまま読み戻せる', () => {
    const beat = { beatOrigin: 0.75, beatMode: 'detected', beatTimes: [2.3, 2.769, 3.238], beatFirst: 1 };
    const saved = buildProject({ ...base, settings: { ...settings, ...beat } });
    expect(saved).toMatchObject(beat);
    expect(parseProject(JSON.parse(JSON.stringify(saved)))).toMatchObject(beat);
  });
  it('検出した拍のうち、前の拍と 0.05 秒未満しか離れていないものは落とす', () => {
    const p = parseProject({ version: 3, images: base.images, points: [], beatTimes: [1, 1, 1.02, 1.5, 1.5, 2] });
    expect(p.beatTimes).toEqual([1, 1.5, 2]);
  });
  it('古いファイル（拍の項目が無い）は BPM で刻む・1拍目 0 秒として読む', () => {
    const p = parseProject({ version: 3, images: base.images, points: [] });
    expect(p).toMatchObject({ beatOrigin: 0, beatMode: 'bpm', beatTimes: [], beatFirst: 0 });
  });
  it('検出した拍は数だけを小さい順に読み、2つ未満なら BPM で刻む', () => {
    const p = parseProject({
      version: 3,
      images: base.images,
      points: [],
      beatMode: 'detected',
      beatTimes: [3, 'x', -1, 1, null, 2],
      beatFirst: 99,
      beatOrigin: -5,
    });
    expect(p.beatTimes).toEqual([1, 2, 3]);
    expect(p.beatFirst).toBe(2);
    expect(p.beatOrigin).toBe(0);
    expect(
      parseProject({ version: 3, images: base.images, points: [], beatMode: 'detected', beatTimes: [1] }).beatMode,
    ).toBe('bpm');
  });
});
