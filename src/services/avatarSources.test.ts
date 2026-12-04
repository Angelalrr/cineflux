import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMALS_3D_AVATARS,
  AVATAR_GALLERY,
  DEFAULT_PROFILES,
  DICEBEAR_AVATARS,
  POKEMON_AVATARS,
  type AvatarOption,
} from '../types/profile';
import {
  dedupeAvatarOptions,
  dedupeByCharacterName,
  getInstantAvatarSections,
} from './avatarSources';

test('DICEBEAR_AVATARS generates 25+ dynamic avatars across all 5 styles', () => {
  assert.ok(DICEBEAR_AVATARS.length >= 25);
  for (const style of ['bottts', 'pixel-art', 'fun-emoji', 'thumbs', 'lorelei']) {
    assert.ok(
      DICEBEAR_AVATARS.some((a) => a.url.includes(`/${style}/svg?`)),
      `Missing style ${style}`
    );
  }
});

test('POKEMON_AVATARS includes IDs 1..45 plus favorites 94, 133, 143, 149, 150', () => {
  assert.equal(POKEMON_AVATARS.length, 50);
  assert.ok(POKEMON_AVATARS.some((p) => p.url.endsWith('/25.png') && p.label === 'Pikachu'));
  assert.ok(POKEMON_AVATARS.some((p) => p.url.endsWith('/150.png') && p.label === 'Mewtwo'));
});

test('no real human portrait photos (Unsplash) exist in static gallery or default profiles', () => {
  const hasUnsplash = AVATAR_GALLERY.some((a) => a.url.includes('unsplash.com'));
  assert.equal(hasUnsplash, false);

  const defaultHasUnsplash = DEFAULT_PROFILES.some((p) =>
    p.avatarUrl.includes('unsplash.com')
  );
  assert.equal(defaultHasUnsplash, false);
  assert.ok(ANIMALS_3D_AVATARS.length >= 23);
});

test('dedupeByCharacterName deduplicates Amiibo characters without repeating names', () => {
  const sample = [
    { character: 'Mario', image: 'https://img.test/mario-1.png' },
    { character: 'Mario ', image: 'https://img.test/mario-2.png' },
    { character: 'Link', image: 'https://img.test/link.png' },
    { character: 'Zelda', image: '' },
  ];
  const deduped = dedupeByCharacterName(sample);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].image, 'https://img.test/mario-1.png');
  assert.equal(deduped[1].character, 'Link');
});

test('dedupeAvatarOptions and getInstantAvatarSections return clean ordered sections', () => {
  const sample: AvatarOption[] = [
    { id: '1', label: 'A', section: 'anime', url: 'https://example.com/1.png' },
    { id: '2', label: 'B', section: 'anime', url: 'https://example.com/1.png' },
    { id: '3', label: 'C', section: 'anime', url: 'https://example.com/2.png' },
  ];
  assert.equal(dedupeAvatarOptions(sample).length, 2);

  const instant = getInstantAvatarSections();
  assert.equal(instant.length, 2);
  assert.equal(instant[0].id, 'classics3d');
  assert.equal(instant[1].id, 'pokemon');
});
