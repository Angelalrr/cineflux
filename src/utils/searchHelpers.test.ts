import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterLocalItemsByQuery,
  matchGenresFromQuery,
  mergeAndRankSearchResults,
  normalizeText,
  resolveKeywordSearchTerms,
} from './searchHelpers';
import type { Genre, MediaItem } from '../types/tmdb';

test('normalizeText strips accents, lowercases, and trims', () => {
  assert.equal(normalizeText('  Navidád  '), 'navidad');
  assert.equal(normalizeText('ACCIÓN y Ficción'), 'accion y ficcion');
  assert.equal(normalizeText('Películas'), 'peliculas');
});

test('resolveKeywordSearchTerms translates Spanish themes to English keywords', () => {
  const navTerms = resolveKeywordSearchTerms('Navidád');
  assert.ok(navTerms.includes('christmas'));

  const timeTerms = resolveKeywordSearchTerms('viajes en el tiempo');
  assert.ok(timeTerms.includes('time travel'));

  const animeTerms = resolveKeywordSearchTerms('zombis');
  assert.ok(animeTerms.includes('zombie'));
});

test('matchGenresFromQuery resolves Spanish genres and anime special case', () => {
  const movieGenres: Genre[] = [
    { id: 27, name: 'Terror' },
    { id: 35, name: 'Comedia' },
    { id: 878, name: 'Ciencia ficción' },
  ];
  const tvGenres: Genre[] = [
    { id: 35, name: 'Comedia' },
    { id: 10765, name: 'Sci-Fi & Fantasy' },
  ];

  const scifi = matchGenresFromQuery('ciencia ficcion', movieGenres, tvGenres);
  assert.deepEqual(scifi.movieGenreIds, [878]);

  const anime = matchGenresFromQuery('Anime', movieGenres, tvGenres);
  assert.deepEqual(anime.movieGenreIds, [16]);
  assert.equal(anime.originalLanguage, 'ja');
});

test('filterLocalItemsByQuery finds matches inside overview regardless of accents or case', () => {
  const pool: MediaItem[] = [
    {
      id: 1,
      title: 'El Grinch',
      overview: 'Una criatura gruñona planea arruinar la NAVIDAD del pueblo.',
      backdrop_path: '/g.jpg',
      poster_path: null,
      vote_average: 7.2,
    },
    {
      id: 2,
      title: 'Duna',
      overview: 'Un viaje épico por el desierto de Arrakis.',
      backdrop_path: '/d.jpg',
      poster_path: null,
      vote_average: 8.1,
    },
  ];

  const matches = filterLocalItemsByQuery('navidád', pool);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 1);
});

test('mergeAndRankSearchResults ranks direct title matches before thematic overview matches and deduplicates', () => {
  const titleItem: MediaItem = {
    id: 10,
    media_type: 'movie',
    title: 'Crónicas de Navidad',
    overview: 'Dos hermanos ayudan a Santa.',
    backdrop_path: '/cn.jpg',
    poster_path: null,
    vote_average: 7.5,
    popularity: 40,
  };
  const thematicItem: MediaItem = {
    id: 20,
    media_type: 'movie',
    title: 'Mi pobre angelito',
    overview: 'Un niño defiende su casa en Nochebuena.',
    backdrop_path: '/mpa.jpg',
    poster_path: null,
    vote_average: 8.0,
    popularity: 120,
  };
  const duplicateThematic: MediaItem = { ...titleItem, popularity: 999 };

  const ranked = mergeAndRankSearchResults(
    'navidad',
    [titleItem],
    [thematicItem, duplicateThematic],
    [],
    []
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 10);
  assert.equal(ranked[1].id, 20);
});
