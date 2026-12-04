import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveSkipPrompt,
  mergeSkipSegments,
  normalizeIntroDbResponse,
  normalizeTheIntroDbResponse,
  shouldShowNextEpisodeCard,
} from './skipSegments';

test('normalizeTheIntroDbResponse treats null start_ms as 0 ONLY for intro/recap and rejects null/0/early credits', () => {
  const result = normalizeTheIntroDbResponse({
    intro: [{ start_ms: null, end_ms: 40000 }],
    recap: [{ start_ms: null, end_ms: 20000 }],
    credits: [{ start_ms: null, end_ms: 2600000 }],
  });

  assert.deepEqual(result.intro, { start: 0, end: 40 });
  assert.deepEqual(result.recap, { start: 0, end: 20 });
  assert.equal(result.credits, undefined);

  const zeroOrEarly = normalizeTheIntroDbResponse({
    credits: [{ start_ms: 0, end_ms: 2600000 }, { start_ms: 90000, end_ms: 120000 }],
  });
  assert.equal(zeroOrEarly.credits, undefined);

  const validCredits = normalizeTheIntroDbResponse({
    intro: [{ start_ms: null, end_ms: 40000 }],
    credits: [{ start_ms: 7726802, end_ms: null }],
  });
  assert.deepEqual(validCredits.credits, { start: 7726.802, end: null });
  assert.equal(validCredits.source, 'theintrodb');
});

test('normalizeIntroDbResponse maps valid outro/post_credits and ignores null/0/early outro', () => {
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

  const invalidOutro = normalizeIntroDbResponse({
    intro: { start_sec: null, end_sec: 45 },
    outro: { start_sec: null, end_sec: 2600 },
    post_credits: { start_sec: 0, end_sec: 2600 },
  });
  assert.deepEqual(invalidOutro.intro, { start: 0, end: 45 });
  assert.equal(invalidOutro.credits, undefined);
  assert.equal(invalidOutro.postCredits, undefined);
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

  assert.deepEqual(getActiveSkipPrompt(segments, 5420, 'movie'), {
    kind: 'postCredits',
    label: 'Saltar créditos',
    targetTime: 5710,
  });
  assert.equal(getActiveSkipPrompt(segments, 5420, 'series'), null);
});

test('shouldShowNextEpisodeCard strictly prevents triggering at start, loading, invalid credits, or swaps', () => {
  const withValidCredits = { credits: { start: 2500, end: null } };
  // Loading / zero duration / start of episode must NEVER trigger
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 0, 0, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 10, Number.NaN, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 30, 80, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 45, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 2505, 2600, 'series', { isSwappingSource: true }), false);

  // Valid credits (> 120 and >= 55% of duration) triggers when reached
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 2490, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 2505, 2600, 'series'), true);
  assert.equal(shouldShowNextEpisodeCard(withValidCredits, 2505, 2600, 'movie'), false);

  // Bogus credits (0, <= 120, or < 55% of duration) are ignored and fall back to last 35s
  const withBogusZeroCredits = { credits: { start: 0, end: 2600 } };
  assert.equal(shouldShowNextEpisodeCard(withBogusZeroCredits, 70, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withBogusZeroCredits, 2570, 2600, 'series'), true);

  const withEarlyCredits = { credits: { start: 400, end: 500 } };
  assert.equal(shouldShowNextEpisodeCard(withEarlyCredits, 450, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withEarlyCredits, 2566, 2600, 'series'), true);

  // Without credits: requires duration > 90, currentTime > 60, and remaining <= 35s
  const withoutCredits = { intro: { start: 10, end: 60 } };
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 65, 90, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 55, 85, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 2500, 2600, 'series'), false);
  assert.equal(shouldShowNextEpisodeCard(withoutCredits, 2566, 2600, 'series'), true);

  // onEnded fallback displays card unless swapping source
  assert.equal(
    shouldShowNextEpisodeCard(withoutCredits, 2600, 2600, 'series', { endedForNext: true }),
    true
  );
  assert.equal(
    shouldShowNextEpisodeCard(withoutCredits, 2600, 2600, 'series', {
      endedForNext: true,
      isSwappingSource: true,
    }),
    false
  );
});
