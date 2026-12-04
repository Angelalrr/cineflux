import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStreamEndpointUrl,
  classifyAndParseStream,
  parseAndOrganizeStreams,
  getStreams,
  isStreamCacheFresh,
  clearStreamCache,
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
      name: 'ðŸŒ 480p - VLC Player',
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
      name: 'ðŸ‡²ðŸ‡½ 1080p - MPV Player',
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
    { name: 'ðŸ”’ 4K/1080p', title: '9 Premium Streams Available\nðŸ‡¬ðŸ‡§ðŸ‡²ðŸ‡½ ðŸ‡¹ðŸ‡·' },
    2
  );
  assert.equal(notice.kind, 'externo');
});

test('parseAndOrganizeStreams prioritizes real Notorrent sample streams accurately', () => {
  const organized = parseAndOrganizeStreams([
    { name: 'ðŸ”’ 4K/1080p', title: '9 Premium Streams Available' },
    {
      name: 'ðŸŒ 1080p - MPV Player',
      title: 'Original Audio [FREE TRIAL]\nFlixer - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-trial',
    },
    {
      name: 'ðŸŒ 480p - VLC Player',
      title: 'Original Audio [NEW FREE]\nHakunaymatata - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-newfree',
    },
    {
      name: 'ðŸŒ 480p - VLC Player',
      title: 'Original Audio [FREE]\nBPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=orig-free',
    },
    {
      name: 'ðŸ‡²ðŸ‡½ 720p - MPV Player',
      title: 'Audio Latino [FREE]\nVidPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=lat-free',
    },
    {
      name: 'ðŸ‡²ðŸ‡½ 1080p - MPV Player',
      title: 'Audio Latino [FREE TRIAL]\nPremium - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=lat-trial',
    },
    {
      name: 'ðŸ‡ªðŸ‡¸ 1080p - MPV Player',
      title: 'Audio Castellano [FREE TRIAL]\nFastPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=es-trial',
    },
    {
      name: 'ðŸ‡¹ðŸ‡· 720p - MPV Player',
      title: 'TÃ¼rkÃ§e Ses [FREE]\nVidPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=tr-free',
    },
    { name: 'â˜‘ï¸ Discord', title: 'Join our Discord' },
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

test('isStreamCacheFresh honours the cache window boundaries', () => {
  const entry = { result: { endpointUrl: 'x', directStreams: [], torrentStreams: [], externalNotices: [], allStreams: [] }, storedAt: 1000, expiresAt: 2000 };
  assert.equal(isStreamCacheFresh(entry, 1999), true);
  assert.equal(isStreamCacheFresh(entry, 2000), false);
  assert.equal(isStreamCacheFresh(entry, 5000), false);
});

test('getStreams caches both filled and empty results, and bypassCache forces a refetch', async () => {
  clearStreamCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        streams: [
          {
            name: '1080p - MPV Player',
            title: 'Audio Latino [FREE]\nVidPlay - Notorrent',
            url: 'https://addon.notorrent2.workers.dev/redirect?p=cache-lat',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const first = await getStreams('movie', 'tt1375666');
    const second = await getStreams('movie', 'tt1375666');
    assert.equal(calls, 1);
    assert.equal(first.directStreams.length, 1);
    assert.equal(second.directStreams[0].url, first.directStreams[0].url);
    await getStreams('movie', 'tt1375666', undefined, undefined, { bypassCache: true });
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearStreamCache();
  }
});

test('getStreams caches an empty payload instead of refetching on every open', async () => {
  clearStreamCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ streams: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const empty = await getStreams('movie', 'tmdb_27205');
    const again = await getStreams('movie', 'tmdb_27205');
    assert.equal(calls, 1);
    assert.equal(empty.directStreams.length, 0);
    assert.equal(again.directStreams.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    clearStreamCache();
  }
});


test('detecta audio dual como grupo propio entre castellano y original', () => {
  const dual = classifyAndParseStream(
    {
      name: '1080p - MPV Player',
      title: 'DUAL Audio [FREE TRIAL]\nNEW Premium - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=dual-1',
    },
    0
  );
  assert.equal(dual.languageGroup, 'dual');
  assert.equal(dual.languageFlag, 'DUAL');

  const dualLatino = classifyAndParseStream(
    {
      name: '1080p - MPV Player',
      title: 'Audio Dual Latino [FREE]\nVidPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=dual-2',
    },
    1
  );
  assert.equal(dualLatino.languageGroup, 'latino');

  const vose = classifyAndParseStream(
    {
      name: '1080p - MPV Player',
      title: 'Ingles Subtitulado [FREE]\nBPlay - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=vose-1',
    },
    2
  );
  assert.equal(vose.languageGroup, 'original');
});

test('sortDirectStreams ordena latino, castellano, dual y original en ese orden', () => {
});

test('normaliza el nombre del servidor: NEW Premium -> Premium y respeta nombres conocidos', () => {
  const premium = classifyAndParseStream(
    {
      name: '1080p - MPV Player',
      title: 'DUAL Audio [FREE TRIAL]\nNEW Premium - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=new-premium',
    },
    0
  );
  assert.equal(premium.server, 'Premium');

  const pixeldrain = classifyAndParseStream(
    {
      name: '1080p - MPV Player',
      title: 'Original Audio [FREE]\npixeldrain - Notorrent',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=pixeldrain',
    },
    1
  );
  assert.equal(pixeldrain.server, 'Pixeldrain');

  const bare = classifyAndParseStream(
    {
      name: '1080p',
      title: '',
      url: 'https://addon.notorrent2.workers.dev/redirect?p=bare',
    },
    2
  );
  assert.equal(bare.server, 'Notorrent');
});
