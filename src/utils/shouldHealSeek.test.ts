import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldHealSeek } from './playerEngineHelpers.ts';

const base = {
  videoError: false,
  targetTime: 600,
  currentTime: 120,
  anchorTime: 120,
  bufferedEnd: 180,
  inPlaceRetries: 0,
};

test('un salto lento que avanza no cambia de fuente', () => {
  assert.equal(shouldHealSeek({ ...base, currentTime: 300 }), false);
});

test('un salto que ya llego cerca del objetivo no cambia de fuente', () => {
  assert.equal(shouldHealSeek({ ...base, currentTime: 599 }), false);
});

test('si el buffer cubre el destino no cambia de fuente', () => {
  assert.equal(shouldHealSeek({ ...base, bufferedEnd: 640 }), false);
});

test('un salto trabado sin buffer pide reintento en sitio antes de rotar', () => {
  assert.equal(shouldHealSeek(base), false);
  assert.equal(shouldHealSeek({ ...base, inPlaceRetries: 1 }), true);
});

test('un error real del elemento de video rota de fuente de inmediato', () => {
  assert.equal(shouldHealSeek({ ...base, videoError: true }), true);
});

