import { describe, it, expect } from 'vitest';
import { buildProject, parseProject } from '../../js/core/project.js';
import { point } from '../../js/core/camera.js';

const settings = { bpm: 120, beats: 4, autoBeat: false, metro: false, metroVolume: 30 };

describe('buildProject / parseProject', () => {
  it('保存した中身をそのまま読み戻せる', () => {
    const points = [point(0.1, 0.2, 300), { ...point(0.5, 0.5, 100), ease: 'cut', curve: -40 }];
    const saved = buildProject({ imageData: 'data:image/png;base64,AAA', points, firstStart: 1.5, settings });
    expect(saved).toMatchObject({ version: 2, audio: null });
    const loaded = parseProject(JSON.parse(JSON.stringify(saved)));
    expect(loaded.points).toEqual(points);
    expect(loaded).toMatchObject({ firstStart: 1.5, ...settings, audio: null });
  });

  it('範囲外の値は範囲内に直し、知らない緩急は既定に戻す', () => {
    const p = parseProject({
      version: 1,
      image: 'data:image/png;base64,AAA',
      points: [{ x: 2, y: -1, z: 5000, r: 90, hold: -1, travel: 99999, ease: 'wobble', curve: 300 }],
      bpm: 9999,
      beats: 3,
    });
    expect(p.points[0]).toEqual({
      x: 1,
      y: 0,
      z: 1000,
      r: 30,
      hold: 0,
      travel: 3600,
      ease: 'smooth',
      zoomEase: 'same',
      rotationEase: 'same',
      curve: 100,
    });
    expect(p).toMatchObject({ bpm: 400, beats: 1, autoBeat: true, metroVolume: 100 });
  });

  it('クリック音量は 300% まで残し、超えたら 300% にする', () => {
    const base = { version: 2, image: 'data:image/png;base64,A', points: [] };
    expect(parseProject({ ...base, metroVolume: 250 }).metroVolume).toBe(250);
    expect(parseProject({ ...base, metroVolume: 999 }).metroVolume).toBe(300);
  });

  it.each([
    ['版が違う', { version: 3, image: 'data:image/png;base64,A', points: [] }],
    ['画像が dataURL でない', { version: 2, image: 'https://example.com/a.png', points: [] }],
    ['地点が配列でない', { version: 2, image: 'data:image/png;base64,A', points: {} }],
    ['中身が無い', null],
  ])('%s ものは読み込まない', (_, json) => {
    expect(() => parseProject(json)).toThrow();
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
