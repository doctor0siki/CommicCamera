import { describe, it, expect } from 'vitest';
import { formats, formatLabel } from '../../js/core/formats.js';

describe('formats', () => {
  it('対応している形式だけを優先順に返す', () => {
    const webmOnly = (t) => t.startsWith('video/webm');
    expect(formats(false, webmOnly)[0]).toBe('video/webm;codecs=vp9');
    expect(formats(true, webmOnly)[0]).toBe('video/webm;codecs=vp9,opus');
  });
  it('表示の説明', () => {
    expect(formatLabel(['video/mp4;codecs=avc1.420034'])).toBe('MP4 対応');
    expect(formatLabel(['video/webm'])).toBe('WebM 対応');
    expect(formatLabel([])).toBe('書き出し非対応');
  });
});
