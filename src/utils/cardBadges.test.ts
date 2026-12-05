import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MediaItem } from '../types/tmdb';
import {
  getCardEditorialBadge,
  getTop10CardHeightPx,
  getTop10ScaleFactor,
} from './cardBadges';

function makeItem(overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 1,
    overview: 'Sinopsis',
    backdrop_path: '/b.jpg',
    poster_path: '/p.jpg',
    vote_average: 7.2,
    ...overrides,
  };
}

describe('cardBadges helpers', () => {
  const nowMs = Date.parse('2026-06-01T12:00:00Z');

  it('assigns "Recién agregada" to movies released within 45 days', () => {
    const movie = makeItem({
      media_type: 'movie',
      title: 'Estreno reciente',
      release_date: '2026-05-10',
    });
    assert.deepEqual(getCardEditorialBadge(movie, nowMs), {
      kind: 'recently-added',
      label: 'Recién agregada',
    });
  });

  it('assigns "Nueva temporada" to recent series within 180 days with high popularity', () => {
    const recentTv = makeItem({
      media_type: 'tv',
      name: 'Serie Nueva',
      first_air_date: '2026-05-20',
    });
    assert.deepEqual(getCardEditorialBadge(recentTv, nowMs), {
      kind: 'new-season',
      label: 'Nueva temporada',
    });

    const hotSeasonTv = makeItem({
      media_type: 'tv',
      name: 'Temporada Caliente',
      first_air_date: '2026-02-01',
      popularity: 120,
    });
    assert.deepEqual(getCardEditorialBadge(hotSeasonTv, nowMs), {
      kind: 'new-season',
      label: 'Nueva temporada',
    });
  });

  it('assigns "Muy vista" to older high-popularity or acclaimed titles and null to regular catalog', () => {
    const popular = makeItem({
      media_type: 'movie',
      title: 'Clásico Hit',
      release_date: '2022-01-10',
      popularity: 360,
    });
    assert.deepEqual(getCardEditorialBadge(popular, nowMs), {
      kind: 'popular',
      label: 'Muy vista',
    });

    const regular = makeItem({
      media_type: 'movie',
      title: 'Regular',
      release_date: '2021-01-10',
      popularity: 40,
      vote_count: 500,
      vote_average: 7.1,
    });
    assert.equal(getCardEditorialBadge(regular, nowMs), null);
  });

  it('strictly decreases Top 10 scale and height from #1 to #10', () => {
    assert.equal(getTop10ScaleFactor(1), 1.0);
    assert.equal(getTop10ScaleFactor(10), 0.54);
    assert.equal(getTop10CardHeightPx(1, true), 220);

    for (let rank = 1; rank < 10; rank += 1) {
      assert.ok(
        getTop10ScaleFactor(rank) > getTop10ScaleFactor(rank + 1),
        `Expected rank ${rank} scale > rank ${rank + 1}`
      );
      assert.ok(
        getTop10CardHeightPx(rank, true) > getTop10CardHeightPx(rank + 1, true),
        `Expected rank ${rank} height > rank ${rank + 1}`
      );
    }
  });
});
