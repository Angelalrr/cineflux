import test from 'node:test';
import assert from 'node:assert/strict';
import type { MediaItem } from '../types/tmdb.ts';
import {
  formatRemainingMinutes,
  formatResumeToastMessage,
  formatTimeMmSs,
  getSortedContinueWatching,
  getWatchProgressStorageKey,
  parseWatchProgressStorage,
  removeWatchProgressEntry,
  shouldAutoResume,
  upsertWatchProgress,
  type WatchProgressMap,
} from './watchProgressHelpers.ts';

const SAMPLE_MOVIE: MediaItem = {
  id: 603,
  media_type: 'movie',
  title: 'Matrix',
  overview: 'Neo descubre la verdad.',
  backdrop_path: '/matrix-bg.jpg',
  poster_path: '/matrix-poster.jpg',
  vote_average: 8.2,
  genre_ids: [28, 878],
};

const SAMPLE_SERIES: MediaItem = {
  id: 1399,
  media_type: 'tv',
  name: 'Game of Thrones',
  overview: 'Nueve familias nobles...',
  backdrop_path: '/got-bg.jpg',
  poster_path: '/got-poster.jpg',
  vote_average: 8.4,
  genre_ids: [18, 10765],
};

test('getWatchProgressStorageKey isolates storage per profile', () => {
  assert.equal(getWatchProgressStorageKey('alex'), 'cineflux_progress_alex');
  assert.equal(getWatchProgressStorageKey('sofia'), 'cineflux_progress_sofia');
  assert.equal(getWatchProgressStorageKey(null), 'cineflux_progress_default');
});

test('upsertWatchProgress saves movie progress and removes it once > 94%', () => {
  let map: WatchProgressMap = {};
  map = upsertWatchProgress(map, {
    item: SAMPLE_MOVIE,
    imdbId: 'tt0133093',
    mediaType: 'movie',
    currentTime: 2530,
    duration: 8160,
    now: 1000,
  });

  const saved = map['movie-603'];
  assert.ok(saved);
  assert.equal(saved.currentTime, 2530);
  assert.equal(saved.progressPercent, 31);
  assert.equal(saved.imdbId, 'tt0133093');

  // >94% removes finished movie from Continuar viendo
  map = upsertWatchProgress(map, {
    item: SAMPLE_MOVIE,
    mediaType: 'movie',
    currentTime: 7800,
    duration: 8160,
    now: 2000,
  });
  assert.equal(map['movie-603'], undefined);
  assert.equal(getSortedContinueWatching(map).length, 0);
});

test('upsertWatchProgress tracks series episode and advances to next episode at >94%', () => {
  let map: WatchProgressMap = {};
  map = upsertWatchProgress(map, {
    item: SAMPLE_SERIES,
    mediaType: 'series',
    currentTime: 1105,
    duration: 3600,
    season: 1,
    episode: 1,
    episodeName: 'Se acerca el invierno',
    now: 1000,
  });

  assert.equal(map['tv-1399']?.season, 1);
  assert.equal(map['tv-1399']?.episode, 1);
  assert.equal(map['tv-1399']?.episodeProgress?.['1:1']?.completed, false);

  // Reach >94% -> auto-advance saved marker to T1:E2 at 0s while marking 1:1 completed
  map = upsertWatchProgress(map, {
    item: SAMPLE_SERIES,
    mediaType: 'series',
    currentTime: 3450,
    duration: 3600,
    season: 1,
    episode: 1,
    episodeName: 'Se acerca el invierno',
    nextEpisode: {
      season: 1,
      episode: 2,
      episodeName: 'El Camino Real',
    },
    now: 2000,
  });

  const updated = map['tv-1399'];
  assert.ok(updated);
  assert.equal(updated.season, 1);
  assert.equal(updated.episode, 2);
  assert.equal(updated.episodeName, 'El Camino Real');
  assert.equal(updated.currentTime, 0);
  assert.equal(updated.progressPercent, 0);
  assert.equal(updated.episodeProgress?.['1:1']?.completed, true);
  assert.equal(updated.episodeProgress?.['1:1']?.progressPercent, 100);
});

test('getSortedContinueWatching sorts by updatedAt descending and removes items via removeWatchProgressEntry', () => {
  let map: WatchProgressMap = {};
  map = upsertWatchProgress(map, {
    item: SAMPLE_MOVIE,
    mediaType: 'movie',
    currentTime: 120,
    duration: 3600,
    now: 100,
  });
  map = upsertWatchProgress(map, {
    item: SAMPLE_SERIES,
    mediaType: 'series',
    currentTime: 300,
    duration: 3000,
    season: 2,
    episode: 4,
    now: 500,
  });

  const sorted = getSortedContinueWatching(map);
  assert.deepEqual(
    sorted.map((x) => x.tmdbId),
    [1399, 603]
  );

  map = removeWatchProgressEntry(map, 1399, 'tv');
  assert.deepEqual(
    getSortedContinueWatching(map).map((x) => x.tmdbId),
    [603]
  );
});

test('shouldAutoResume checks 10s..94% window and matching season/episode for series', () => {
  const movieSaved = upsertWatchProgress(
    {},
    {
      item: SAMPLE_MOVIE,
      mediaType: 'movie',
      currentTime: 2530,
      duration: 8160,
    }
  )['movie-603'];
  assert.equal(shouldAutoResume(movieSaved, 'movie'), true);

  const tooEarly = { ...movieSaved, currentTime: 8 };
  assert.equal(shouldAutoResume(tooEarly, 'movie'), false);

  const seriesSaved = upsertWatchProgress(
    {},
    {
      item: SAMPLE_SERIES,
      mediaType: 'series',
      currentTime: 1105,
      duration: 3600,
      season: 2,
      episode: 4,
    }
  )['tv-1399'];
  assert.equal(shouldAutoResume(seriesSaved, 'series', 2, 4), true);
  assert.equal(shouldAutoResume(seriesSaved, 'series', 2, 5), false);
});

test('formatting helpers and storage parser handle edge cases cleanly', () => {
  assert.equal(formatTimeMmSs(1105), '18:25');
  assert.equal(formatTimeMmSs(3725), '1:02:05');
  assert.equal(formatRemainingMinutes(1200, 2640), '24 min restantes');

  const seriesItem = upsertWatchProgress(
    {},
    {
      item: SAMPLE_SERIES,
      mediaType: 'series',
      currentTime: 1105,
      duration: 3600,
      season: 2,
      episode: 4,
    }
  )['tv-1399'];
  assert.equal(
    formatResumeToastMessage(seriesItem),
    'Reanudando T2:E4 desde 18:25'
  );

  const reparsed = parseWatchProgressStorage(
    JSON.stringify({ 'tv-1399': seriesItem, invalid: { foo: 'bar' } })
  );
  assert.equal(Object.keys(reparsed).length, 1);
  assert.equal(reparsed['tv-1399']?.tmdbId, 1399);
});
