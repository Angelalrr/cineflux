import test from 'node:test';
import assert from 'node:assert/strict';
import type { MediaItem } from '../types/tmdb';
import type { WatchProgressMap } from './watchProgressHelpers';
import { pickSmartShuffleItem } from './shuffleHelpers';

function makeMedia(
  id: number,
  voteAverage: number,
  genres: number[],
  mediaType: 'movie' | 'tv' = 'movie'
): MediaItem {
  return {
    id,
    media_type: mediaType,
    title: `Title ${id}`,
    overview: 'Overview',
    backdrop_path: `/b${id}.jpg`,
    poster_path: `/p${id}.jpg`,
    vote_average: voteAverage,
    genre_ids: genres,
  };
}

test('pickSmartShuffleItem filters >= 7.0, excludes completed, respects kidsMode and favoriteGenres', () => {
  const pool: MediaItem[] = [
    makeMedia(1, 6.4, [28]), // below 7.0
    makeMedia(2, 8.5, [28]), // completed
    makeMedia(3, 8.2, [18]), // drama (not favorite)
    makeMedia(4, 7.9, [28, 878]), // matches favorite genre 28/878
    makeMedia(5, 8.8, [16, 10751]), // kids-friendly animation
    makeMedia(6, 8.6, [27, 53]), // horror/thriller blocked for kids
  ];

  const progressMap: WatchProgressMap = {
    'movie-2': {
      tmdbId: 2,
      mediaType: 'movie',
      title: 'Title 2',
      poster_path: '/p2.jpg',
      backdrop_path: '/b2.jpg',
      vote_average: 8.5,
      genre_ids: [28],
      currentTime: 5800,
      duration: 6000,
      progressPercent: 96.6,
      updatedAt: 1000,
    },
  };

  const adultPick = pickSmartShuffleItem({
    pool,
    favoriteGenres: [28, 878],
    kidsMode: false,
    progressMap,
    randomFn: () => 0,
  });
  assert.equal(adultPick?.id, 4);

  const excludePicked = pickSmartShuffleItem({
    pool,
    favoriteGenres: [28, 878],
    kidsMode: false,
    progressMap,
    excludeKeys: new Set(['movie-4']),
    randomFn: () => 0,
  });
  // Falls back to remaining >= 7.0 non-completed items
  assert.ok(excludePicked && excludePicked.id !== 4 && excludePicked.id !== 2 && excludePicked.id !== 1);

  const kidsPick = pickSmartShuffleItem({
    pool,
    favoriteGenres: [27],
    kidsMode: true,
    progressMap: {},
    randomFn: () => 0,
  });
  assert.equal(kidsPick?.id, 5);
});
