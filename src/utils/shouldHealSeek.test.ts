import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldHealSeek } from './playerEngineHelpers.ts';

const base = {
  videoError: false,
  targetTime: 600,
  currentTime: 120,
  anchorTime: 120,
  bufferedEnd: 180,
  seeking: false,
  readyState: 4,
};

test('un salto lento que avanza no cambia de fuente', () => {
  assert.equal(
    shouldHealSeek({ ...base, currentTime: 300, readyState: 1, seeking: true }),
    false
  );
});

test('un salto que ya llego al objetivo con datos no cambia de fuente', () => {
  assert.equal(shouldHealSeek({ ...base, currentTime: 599 }), false);
});

test('si el buffer cubre el destino no cambia de fuente', () => {
  assert.equal(shouldHealSeek({ ...base, bufferedEnd: 640 }), false);
});

test('un salto clavado en el ancla sin datos si necesita curacion', () => {
  assert.equal(
    shouldHealSeek({ ...base, currentTime: 120, readyState: 1 }),
    true
  );
});

test('seeking eterno sobre el objetivo con readyState bajo si necesita curacion', () => {
  assert.equal(
    shouldHealSeek({
      ...base,
      currentTime: 600,
      targetTime: 600,
      seeking: true,
      readyState: 1,
    }),
    true
  );
});

test('posicion en el objetivo con datos listos no cambia de fuente', () => {
  assert.equal(
    shouldHealSeek({ ...base, currentTime: 600, targetTime: 600, readyState: 3 }),
    false
  );
});

test('un error real del elemento de video pide curacion de inmediato', () => {
  assert.equal(shouldHealSeek({ ...base, videoError: true }), true);
});
