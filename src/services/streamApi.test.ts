import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStreamEndpointUrl,
  classifyAndParseStream,
  parseAndOrganizeStreams,
  STREAM_BASE_URL,
} from './streamApi.ts';

test('buildStreamEndpointUrl validates IMDb/tmdb ID format and builds movie/series URLs without escaping colons', () => {
  assert.equal(
    buildStreamEndpointUrl('movie', 'tt0133093'),
    `${STREAM_BASE_URL}/stream/movie/tt0133093.json`
  );
  assert.equal(
    buildStreamEndpointUrl('series', 'tt0944947', 2, 5),
    `${STREAM_BASE_URL}/stream/series/tt0944947:2:5.json`
  );
  assert.equal(
    buildStreamEndpointUrl('movie', 'tmdb_603'),
    `${STREAM_BASE_URL}/stream/movie/tmdb_603.json`
  );
  assert.throws(() => buildStreamEndpointUrl('movie', '133093'));
  assert.throws(() => buildStreamEndpointUrl('series', ''));
});

test('classifyAndParseStream parses real Notorrent streams including [NEW FREE], Premium - Notorrent, and MPV/VLC hints', () => {
  const newFreeDirect = classifyAndParseStream(
    {
      name: '🌐 480p - VLC Player',
      title: 'Original Audio [NEW FREE]\nHakunaymatata - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=5987504.abc',
    },
    0
  );
  assert.equal(newFreeDirect.kind, 'directo');
  assert.equal(newFreeDirect.isFree, true);
  assert.equal(newFreeDirect.freeLabel, 'NEW FREE');
  assert.equal(newFreeDirect.isTrial, false);
  assert.equal(newFreeDirect.server, 'Hakunaymatata');
  assert.equal(newFreeDirect.playerHint, 'VLC Player');
  assert.equal(newFreeDirect.resolution, '480p');

  const trialPremium = classifyAndParseStream(
    {
      name: '🇲🇽 1080p - MPV Player',
      title: 'Audio Latino [FREE TRIAL]\nPremium - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=5987504.def',
    },
    1
  );
  assert.equal(trialPremium.kind, 'directo');
  assert.equal(trialPremium.isFree, false);
  assert.equal(trialPremium.freeLabel, null);
  assert.equal(trialPremium.isTrial, true);
  assert.equal(trialPremium.server, 'Premium');
  assert.equal(trialPremium.playerHint, 'MPV Player');
  assert.equal(trialPremium.languageFlag, 'LAT');

  const notice = classifyAndParseStream(
    { name: '🔒 4K/1080p', title: '9 Premium Streams Available\n🇬🇧🇲🇽 🇹🇷' },
    2
  );
  assert.equal(notice.kind, 'externo');
});

test('parseAndOrganizeStreams prioritizes real Notorrent sample streams accurately', () => {
  const organized = parseAndOrganizeStreams([
    { name: '🔒 4K/1080p', title: '9 Premium Streams Available' },
    {
      name: '🌐 1080p - MPV Player',
      title: 'Original Audio [FREE TRIAL]\nFlixer - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-trial',
    },
    {
      name: '🌐 480p - VLC Player',
      title: 'Original Audio [NEW FREE]\nHakunaymatata - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-newfree',
    },
    {
      name: '🌐 480p - VLC Player',
      title: 'Original Audio [FREE]\nBPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-free',
    },
    {
      name: '🇲🇽 720p - MPV Player',
      title: 'Audio Latino [FREE]\nVidPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=lat-free',
    },
    {
      name: '🇲🇽 1080p - MPV Player',
      title: 'Audio Latino [FREE TRIAL]\nPremium - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=lat-trial',
    },
    {
      name: '🇪🇸 1080p - MPV Player',
      title: 'Audio Castellano [FREE TRIAL]\nFastPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=es-trial',
    },
    {
      name: '🇹🇷 720p - MPV Player',
      title: 'Türkçe Ses [FREE]\nVidPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=tr-free',
    },
    { name: '☑️ Discord', title: 'Join our Discord' },
  ]);

  assert.equal(organized.externalNotices.length, 2);
  assert.equal(organized.directStreams.length, 7);
  assert.deepEqual(
    organized.directStreams.map((s) => s.url),
    [
      'https://addon.notorrent2.workers.dev/redirect?p=lat-free',
      'https://addon.notorrent2.workers.dev/redirect?p=orig-newfree',
      'https://addon.notorrent2.workers.dev/redirect?p=orig-free',
      'https://addon.notorrent2.workers.dev/redirect?p=tr-free',
      'https://addon.notorrent2.workers.dev/redirect?p=lat-trial',
      'https://addon.notorrent2.workers.dev/redirect?p=es-trial',
      'https://addon.notorrent2.workers.dev/redirect?p=orig-trial',
    ]
  );
});
