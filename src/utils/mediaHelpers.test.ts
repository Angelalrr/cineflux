import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMatchScore,
  filterValidMedia,
  formatRuntime,
  getAgeRating,
  getMediaTitle,
  getProgressPercent,
  getReleaseYear,
  inferMediaType,
  pickBestTrailer,
  resolveGenreNames,
} from './mediaHelpers';
import type { MediaItem, VideoResult } from '../types/tmdb';

test('inferMediaType resolves explicit and implicit movie/tv types', () => {
  assert.equal(
    inferMediaType({ id: 1, media_type: 'tv', overview: '', backdrop_path: '/a.jpg', poster_path: null, vote_average: 8 }),
    'tv'
  );
  assert.equal(
    inferMediaType({ id: 2, name: 'Dark', first_air_date: '2017-12-01', overview: '', backdrop_path: '/b.jpg', poster_path: null, vote_average: 8.5 }),
    'tv'
  );
  assert.equal(
    inferMediaType({ id: 3, title: 'Inception', release_date: '2010-07-16', overview: '', backdrop_path: '/c.jpg', poster_path: null, vote_average: 8.4 }),
    'movie'
  );
});

test('getMediaTitle and getReleaseYear extract expected Spanish display values', () => {
  const item: MediaItem = {
    id: 10,
    name: 'El juego del calamar',
    first_air_date: '2021-09-17',
    overview: 'Sinopsis',
    backdrop_path: '/bg.jpg',
    poster_path: '/p.jpg',
    vote_average: 7.8,
  };
  assert.equal(getMediaTitle(item), 'El juego del calamar');
  assert.equal(getReleaseYear(item), '2021');
});

test('computeMatchScore clamps between 72 and 99', () => {
  assert.equal(computeMatchScore(8.4), 96);
  assert.equal(computeMatchScore(9.5), 99);
  assert.equal(computeMatchScore(2.0), 72);
  assert.ok(computeMatchScore(0, 42) >= 88);
});

test('filterValidMedia excludes persons, duplicates, and missing artwork', () => {
  const items: MediaItem[] = [
    { id: 1, media_type: 'movie', title: 'Valid', overview: '', backdrop_path: '/a.jpg', poster_path: '/p.jpg', vote_average: 7 },
    { id: 1, media_type: 'movie', title: 'Duplicate', overview: '', backdrop_path: '/a.jpg', poster_path: '/p.jpg', vote_average: 7 },
    { id: 2, media_type: 'person', name: 'Actor', overview: '', backdrop_path: null, poster_path: '/actor.jpg', vote_average: 0 },
    { id: 3, media_type: 'tv', name: 'NoImage', overview: '', backdrop_path: null, poster_path: null, vote_average: 7 },
    { id: 4, media_type: 'movie', title: 'PosterOnly', overview: '', backdrop_path: null, poster_path: '/p4.jpg', vote_average: 7 },
  ];
  assert.equal(filterValidMedia(items, false).length, 2);
  assert.equal(filterValidMedia(items, true).length, 1);
});

test('resolveGenreNames caps at 3 and maps TMDB IDs in Spanish', () => {
  const genreMap = { 18: 'Drama', 80: 'Crimen', 53: 'Suspenso', 28: 'Acción' };
  const item: MediaItem = {
    id: 5,
    title: 'Test',
    overview: '',
    backdrop_path: '/a.jpg',
    poster_path: '/b.jpg',
    vote_average: 8,
    genre_ids: [18, 80, 53, 28],
  };
  assert.deepEqual(resolveGenreNames(item, genreMap), ['Drama', 'Crimen', 'Suspenso']);
});

test('pickBestTrailer prioritizes official Spanish YouTube trailers', () => {
  const videos: VideoResult[] = [
    { id: '1', iso_639_1: 'en', iso_3166_1: 'US', key: 'clip1', name: 'Clip', site: 'YouTube', size: 1080, type: 'Clip', official: false },
    { id: '2', iso_639_1: 'en', iso_3166_1: 'US', key: 'trlEn', name: 'Official Trailer', site: 'YouTube', size: 1080, type: 'Trailer', official: true },
    { id: '3', iso_639_1: 'es', iso_3166_1: 'MX', key: 'trlEs', name: 'Tráiler Oficial', site: 'YouTube', size: 1080, type: 'Trailer', official: true },
  ];
  assert.equal(pickBestTrailer(videos)?.key, 'trlEs');
});

test('getAgeRating, getProgressPercent, and formatRuntime produce clean values', () => {
  assert.equal(getAgeRating({ id: 1, overview: '', backdrop_path: '/a.jpg', poster_path: null, vote_average: 7, genre_ids: [27] }), '18+');
  assert.equal(getAgeRating({ id: 2, overview: '', backdrop_path: '/a.jpg', poster_path: null, vote_average: 7, genre_ids: [16] }), '7+');
  const pct = getProgressPercent(550);
  assert.ok(pct >= 18 && pct <= 88);
  assert.equal(formatRuntime(135), '2 h 15 min');
  assert.equal(formatRuntime(48), '48 min');
});
