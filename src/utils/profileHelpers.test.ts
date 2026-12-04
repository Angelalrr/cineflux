import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILES } from '../types/profile';
import type { MediaItem } from '../types/tmdb';
import {
  addOrUpdateProfile,
  buildRelatedSearchSuggestions,
  filterKidsMedia,
  getGenreDisplayLabel,
  isValidProfilePin,
  removeProfileById,
  toggleFavoriteGenre,
  verifyProfilePin,
} from './profileHelpers';

test('addOrUpdateProfile enforces max 5 profiles and updates existing profiles', () => {
  let list = [...DEFAULT_PROFILES]; // 4 profiles
  list = addOrUpdateProfile(list, {
    ...DEFAULT_PROFILES[0],
    id: 'profile-5',
    name: 'Elena',
    isKids: false,
    favoriteGenres: [35, 18],
  });
  assert.equal(list.length, 5);

  const capped = addOrUpdateProfile(list, {
    ...DEFAULT_PROFILES[0],
    id: 'profile-6',
    name: 'Extra',
    isKids: false,
  });
  assert.equal(capped.length, 5);

  const updated = addOrUpdateProfile(list, {
    ...list[0],
    name: 'Alex Pro',
    pin: '1234',
  });
  assert.equal(updated[0].name, 'Alex Pro');
  assert.equal(updated[0].pin, '1234');
});

test('PIN helpers validate 4 digits and verify against profile PIN', () => {
  assert.equal(isValidProfilePin('1234'), true);
  assert.equal(isValidProfilePin('123'), false);
  assert.equal(isValidProfilePin('12ab'), false);

  const locked = { ...DEFAULT_PROFILES[0], pin: '4820' };
  assert.equal(verifyProfilePin(locked, '4820'), true);
  assert.equal(verifyProfilePin(locked, '0000'), false);
  assert.equal(verifyProfilePin(DEFAULT_PROFILES[0], '9999'), true);
});

test('toggleFavoriteGenre caps selections at 3 and rotates cleanly', () => {
  let selected: number[] = [];
  selected = toggleFavoriteGenre(selected, 28, 3);
  selected = toggleFavoriteGenre(selected, 878, 3);
  selected = toggleFavoriteGenre(selected, 53, 3);
  assert.deepEqual(selected, [28, 878, 53]);

  // Adding a 4th drops the oldest and keeps length 3
  selected = toggleFavoriteGenre(selected, 35, 3);
  assert.deepEqual(selected, [878, 53, 35]);

  // Toggling an existing genre removes it
  selected = toggleFavoriteGenre(selected, 53, 3);
  assert.deepEqual(selected, [878, 35]);
  assert.equal(getGenreDisplayLabel(878), 'Ciencia ficción');
});

test('removeProfileById prevents deleting the last remaining profile', () => {
  const single = [DEFAULT_PROFILES[0]];
  assert.equal(removeProfileById(single, single[0].id).length, 1);

  const reduced = removeProfileById(DEFAULT_PROFILES, DEFAULT_PROFILES[1].id);
  assert.equal(reduced.length, 3);
});

test('filterKidsMedia excludes horror/crime/adult items and keeps family/animation', () => {
  const items: MediaItem[] = [
    {
      id: 1,
      title: 'Toy Story',
      overview: '',
      backdrop_path: '/t.jpg',
      poster_path: null,
      vote_average: 8.3,
      genre_ids: [16, 10751, 35],
    },
    {
      id: 2,
      title: 'Saw X',
      overview: '',
      backdrop_path: '/s.jpg',
      poster_path: null,
      vote_average: 7.2,
      genre_ids: [27, 53],
    },
    {
      id: 3,
      title: 'Adult Only',
      overview: '',
      backdrop_path: '/a.jpg',
      poster_path: null,
      vote_average: 6.0,
      adult: true,
      genre_ids: [35],
    },
  ];
  const kidsSafe = filterKidsMedia(items);
  assert.equal(kidsSafe.length, 1);
  assert.equal(kidsSafe[0].id, 1);
});

test('buildRelatedSearchSuggestions generates dynamic Cineflux search chips', () => {
  const results: MediaItem[] = [
    {
      id: 10,
      title: 'Klaus',
      overview: '',
      backdrop_path: '/k.jpg',
      poster_path: null,
      vote_average: 8.4,
      genre_ids: [16, 10751],
    },
    {
      id: 11,
      title: 'El Grinch',
      overview: '',
      backdrop_path: '/g.jpg',
      poster_path: null,
      vote_average: 7.1,
      genre_ids: [35],
    },
  ];
  const suggestions = buildRelatedSearchSuggestions('navidad', results, {
    16: 'Animación',
    10751: 'Familia',
    35: 'Comedia',
  });

  assert.ok(suggestions.includes('Navidad'));
  assert.ok(suggestions.includes('Comedias navideñas'));
  assert.ok(suggestions.length >= 4 && suggestions.length <= 7);
});
