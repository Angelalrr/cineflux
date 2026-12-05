import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDominantRgbFromPixels,
  DEFAULT_AMBIENT_RGB,
  formatAmbientRgb,
  formatAmbientRgba,
  GENRE_AMBIENT_COLORS,
  getFallbackAmbientColor,
} from './ambientColor';

describe('ambientColor helpers', () => {
  it('returns genre-specific fallback color when genreIds match', () => {
    const sciFi = getFallbackAmbientColor([878, 28]);
    assert.deepEqual(sciFi, GENRE_AMBIENT_COLORS[878]);
    assert.deepEqual(getFallbackAmbientColor([]), DEFAULT_AMBIENT_RGB);
    assert.deepEqual(getFallbackAmbientColor([999999]), DEFAULT_AMBIENT_RGB);
  });

  it('weights saturated mid-tone pixels over near-black and near-white pixels', () => {
    // 2 black pixels, 1 bright white pixel, 2 vivid crimson pixels
    const pixels = [
      5, 5, 5, 255,
      10, 8, 8, 255,
      250, 250, 250, 255,
      210, 25, 45, 255,
      200, 35, 55, 255,
    ];
    const rgb = computeDominantRgbFromPixels(pixels);
    assert.ok(rgb.r > 180, `Expected high red channel, got ${rgb.r}`);
    assert.ok(rgb.g < 60, `Expected low green channel, got ${rgb.g}`);
    assert.ok(rgb.b < 70, `Expected low blue channel, got ${rgb.b}`);
  });

  it('falls back cleanly on empty or fully transparent pixel arrays', () => {
    const emptyRes = computeDominantRgbFromPixels([], [14]);
    assert.deepEqual(emptyRes, GENRE_AMBIENT_COLORS[14]);

    const transparentRes = computeDominantRgbFromPixels([200, 10, 10, 0], [16]);
    assert.deepEqual(transparentRes, GENRE_AMBIENT_COLORS[16]);
  });

  it('formats CSS rgb and clamped rgba strings properly', () => {
    assert.equal(formatAmbientRgb({ r: 100, g: 50, b: 25 }), 'rgb(100, 50, 25)');
    assert.equal(
      formatAmbientRgba({ r: 100, g: 50, b: 25 }, 0.35),
      'rgba(100, 50, 25, 0.35)'
    );
    assert.equal(
      formatAmbientRgba({ r: 100, g: 50, b: 25 }, 2),
      'rgba(100, 50, 25, 1)'
    );
  });
});
