import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveSkipPrompt,
  mergeSkipSegments,
  normalizeIntroDbResponse,
  normalizeTheIntroDbResponse,
  shouldShowNextEpisodeCard,
} from './skipSegments.ts';

test('normalizeTheIntroDbResponse handles null start_ms as 0 and null end_ms on credits', () => {
  const result = normalizeTheIntroDbResponse({
    intro: [{ start_ms: null, end_ms: 40000 }],
    credits: [{ start_ms: 7726802, end_ms: null }],
  });

  assert.deepEqual(result.intro, { start: 0, end: 40 });
  assert.deepEqual(result.credits, { start: 7726.802, end: null });
  assert.equal(result.source, 'theintrodb');
});

test('normalizeIntroDbResponse maps outro to credits and post_credits to postCredits', () => {
  const result = normalizeIntroDbResponse({
    intro: { start_sec: 464.2, end_sec: 562.1 },
    recap: null,
    outro: { start_sec: 3631.5, end_sec: 3699.5 },
    post_credits: { start_sec: 3705, end_sec: 3740 },
  });

  assert.deepEqual(result.intro, { start: 464.2, end: 562.1 });
  assert.deepEqual(result.credits, { start: 3631.5, end: 3699.5 });
  assert.deepEqual(result.postCredits, { start: 3705, end: 3740 });
  assert.equal(result.recap, undefined);
  assert.equal(result.source, 'introdb');
});

test('mergeSkipSegments fills missing fields from fallback IntroDB', () => {
  const primary = normalizeTheIntroDbResponse({
    intro: [{ start_ms: 10000, end_ms: 55000 }],
  });
  const fallback = normalizeIntroDbResponse({
    intro: { start_sec: 12, end_sec: 56 },
    outro: { start_sec: 2400, end_sec: 2500 },
    post_credits: { start_sec: 2505, end_sec: 2550 },
  });

  const merged = mergeSkipSegments(primary, fallback);
  assert.deepEqual(merged.intro, { start: 10, end: 55 });
  assert.deepEqual(merged.credits, { start: 2400, end: 2500 });
  assert.deepEqual(merged.postCredits, { start: 2505, end: 2550 });
  assert.equal(merged.source, 'merged');
});

test('getActiveSkipPrompt displays intro/recap only inside [start, end - 1] and credits for movies', () => {
  const segments = {
    recap: { start: 0, end: 25 },
    intro: { start: 30, end: 85 },
    credits: { start: 5400, end: 5700 },
    postCredits: { start: 5710, end: 5750 },
  };

  assert.deepEqual(getActiveSkipPrompt(segments, 10, 'series'), {
    kind: 'recap',
    label: 'Omitir resumen',
    targetTime: 25,
  });
  assert.equal(getActiveSkipPrompt(segments, 24.5, 'series'), null);
  assert.deepEqual(getActiveSkipPrompt(segments, 40, 'series'), {
    kind: 'intro',
    label: 'Omitir intro',
    targetTime: 85,
  });
  assert.equal(getActiveSkipPrompt(segments, 84.5, 'series'), null);

  // Movie credits jumps to postCredits if present
  assert.deepEqual(getActiveSkipPrompt(segments, 5420, 'movie'), {
    kind: 'postCredits',
    label: 'Saltar créditos',
    targetTime: 5710,
  });
  // Series credits does not return skip prompt (handled by Next Episode card)
  assert.equal(getActiveSkipPrompt(segments, 5420, 'series'), null);
});

test('shouldShowNextEpisodeCard uses credits.start when present and falls back to final 35s only when credits absent', () => {
  const withCredits = { credits: { start: 2500, end: null } };
  assert.equal(shouldShowNextEpisodeCard(withCredits, 2490, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withCredits, 2505, 2600, 'series'), true);
  assert.equal(shouldShowNextEpisodeCard(withCredits, 2505, 2600, 'movie'), false);

  const withoutCredits = { intro: { start: 10, end: 60 } };
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 2500, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 2566, 2600, 'series'), true);
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 30, 50, 'series'), false);
});
