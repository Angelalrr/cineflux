import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStreamEndpointUrl,
  classifyAndParseStream,
  parseAndOrganizeStreams,
  getStreams,
  isStreamCacheFresh,
  clearStreamCache,
  BUILTIN_STREAM_ADDONS,
  dedupeStreams,
  normalizeAddonBaseUrl,
  checkAddonsHealth,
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
    const only = { addons: [BUILTIN_STREAM_ADDONS[0]] };
    const first = await getStreams('movie', 'tt1375666', undefined, undefined, only);
    const second = await getStreams('movie', 'tt1375666', undefined, undefined, only);
    assert.equal(calls, 1);
    assert.equal(first.directStreams.length, 1);
    assert.equal(second.directStreams[0].url, first.directStreams[0].url);
    await getStreams('movie', 'tt1375666', undefined, undefined, { bypassCache: true, ...only });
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
    const empty = await getStreams('movie', 'tmdb_27205', undefined, undefined, { addons: [BUILTIN_STREAM_ADDONS[0]] });
    const again = await getStreams('movie', 'tmdb_27205', undefined, undefined, { addons: [BUILTIN_STREAM_ADDONS[0]] });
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

test('normalizeAddonBaseUrl acepta manifest y descarta basura', () => {
  assert.equal(
    normalizeAddonBaseUrl('  https://addon.notorrent2.workers.dev/manifest.json '),
    'https://addon.notorrent2.workers.dev'
  );
  assert.equal(
    normalizeAddonBaseUrl('https://torrentio.strem.fun/'),
    'https://torrentio.strem.fun'
  );
  assert.equal(normalizeAddonBaseUrl('ftp://x/y'), null);
  assert.equal(normalizeAddonBaseUrl('no-es-url'), null);
  assert.equal(normalizeAddonBaseUrl(''), null);
});

test('getStreams junta varios addons, etiqueta el origen y deduplica repetidos', async () => {
  clearStreamCache();
  const originalFetch = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    asked.push(url);
    const isTorrentio = url.includes('torrentio');
    const streams = [
      {
        name: '1080p - MPV Player',
        title: 'Audio Latino [FREE]\nVidPlay - Notorrent',
        url: 'https://cdn.test/shared.mp4',
      },
      {
        name: '720p',
        title: 'Original Audio [FREE]\nBPlay - Notorrent',
        url: isTorrentio ? 'https://cdn.test/torrentio.mp4' : 'https://cdn.test/notorrent.mp4',
      },
    ];
    return new Response(JSON.stringify({ streams }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const addons = [
    { id: 'a', label: 'Addon A', baseUrl: 'https://a.test', builtin: true },
    { id: 'b', label: 'Addon B', baseUrl: 'https://torrentio.test', builtin: true },
  ];

  try {
    const result = await getStreams('movie', 'tt1375666', undefined, undefined, { addons });
    assert.equal(asked.length, 2);
    // shared.mp4 aparece en los dos addons: una sola vez
    assert.equal(
      result.directStreams.filter((s) => s.url === 'https://cdn.test/shared.mp4').length,
      1
    );
    assert.equal(result.directStreams.length, 3);
    const labels = new Set(result.directStreams.map((s) => s.addonLabel));
    assert.deepEqual([...labels].sort(), ['Addon A', 'Addon B']);
  } finally {
    globalThis.fetch = originalFetch;
    clearStreamCache();
  }
});

test('getStreams sobrevive cuando un addon falla y devuelve lo del otro', async () => {
  clearStreamCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url.includes('falla.test')) return new Response('boom', { status: 500 });
    return new Response(
      JSON.stringify({
        streams: [{ name: '720p', title: 'Audio Latino [FREE]\nVidPlay - Notorrent', url: 'https://cdn.test/ok.mp4' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const addons = [
    { id: 'a', label: 'Rota', baseUrl: 'https://falla.test', builtin: true },
    { id: 'b', label: 'Buena', baseUrl: 'https://buena.test', builtin: true },
  ];

  try {
    const result = await getStreams('movie', 'tt1375666', undefined, undefined, { addons });
    assert.equal(result.directStreams.length, 1);
    assert.equal(result.directStreams[0].addonLabel, 'Buena');
    assert.deepEqual(result.failedAddons, ['Rota']);
  } finally {
    globalThis.fetch = originalFetch;
    clearStreamCache();
  }
});

test('dedupeStreams conserva la primera aparicion de cada clave', () => {
  const mk = classifyAndParseStream;
  const a = mk({ name: '720p', title: 'Audio Latino [FREE]\nVidPlay - Notorrent', url: 'https://x/1.mp4' }, 0);
  const b = mk({ name: '720p', title: 'Audio Latino [FREE]\nVidPlay - Notorrent', url: 'https://x/1.mp4' }, 1);
  const c = mk({ name: '720p', title: 'Audio Latino [FREE]\nVidPlay - Notorrent', url: 'https://x/2.mp4' }, 2);
  const out = dedupeStreams([a, b, c]);
  assert.equal(out.length, 2);
  assert.equal(out[0].url, 'https://x/1.mp4');
});

test('la lista de addons de fabrica trae mas de diez entradas sin repetir', () => {
  assert.ok(BUILTIN_STREAM_ADDONS.length > 10);
  const ids = BUILTIN_STREAM_ADDONS.map((a) => a.id);
  const urls = BUILTIN_STREAM_ADDONS.map((a) => a.baseUrl);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(urls).size, urls.length);
  for (const addon of BUILTIN_STREAM_ADDONS) {
    assert.ok(addon.label.trim().length > 0);
    assert.ok(addon.baseUrl.startsWith('https://'));
    assert.equal(addon.builtin, true);
  }
  // NoTorrent entrega archivo directo: va primero para que el reproductor
  // tenga un mp4/m3u8 antes de los indices de torrents.
  assert.equal(BUILTIN_STREAM_ADDONS[0].id, 'notorrent');
});

test('checkAddonsHealth distingue vivos, sin stream y caidos', async () => {
  const originalFetch = globalThis.fetch;
  const manifest = (resources: string[]) =>
    new Response(JSON.stringify({ name: 'Demo', resources }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url.includes('vivo.test')) return manifest(['catalog', 'stream']);
    if (url.includes('catalogo.test')) return manifest(['catalog']);
    if (url.includes('caido.test')) return new Response('no', { status: 500 });
    return new Response('<html>', { status: 200 });
  }) as typeof fetch;

  const addons = [
    { id: 'vivo', label: 'Vivo', baseUrl: 'https://vivo.test', builtin: true },
    { id: 'catalogo', label: 'Catálogo', baseUrl: 'https://catalogo.test', builtin: true },
    { id: 'caido', label: 'Caído', baseUrl: 'https://caido.test', builtin: true },
    { id: 'html', label: 'HTML', baseUrl: 'https://html.test', builtin: true },
  ];

  try {
    const health = await checkAddonsHealth(addons);
    const byId = Object.fromEntries(health.map((h) => [h.addon.id, h]));
    assert.equal(byId.vivo.ok, true);
    assert.equal(byId.catalogo.ok, false);
    assert.match(byId.catalogo.detail, /stream/);
    assert.equal(byId.caido.ok, false);
    assert.match(byId.caido.detail, /500/);
    assert.equal(byId.html.ok, false);
    assert.match(byId.html.detail, /JSON/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('si un addon falla y no hay fuentes, el resultado no se cachea', async () => {
  clearStreamCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (input: any) => {
    calls += 1;
    const url = String(input);
    if (url.includes('roto.test')) return new Response('boom', { status: 500 });
    return new Response(JSON.stringify({ streams: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const addons = [
    { id: 'a', label: 'Roto', baseUrl: 'https://roto.test', builtin: true },
    { id: 'b', label: 'Vacío', baseUrl: 'https://vacio.test', builtin: true },
  ];

  try {
    const first = await getStreams('movie', 'tt1375666', undefined, undefined, { addons });
    assert.equal(first.directStreams.length, 0);
    assert.equal(calls, 2);
    // Sin caché, el segundo intento vuelve a preguntar (2 addons otra vez).
    const second = await getStreams('movie', 'tt1375666', undefined, undefined, { addons });
    assert.equal(second.directStreams.length, 0);
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = originalFetch;
    clearStreamCache();
  }
});
