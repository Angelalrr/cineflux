export const STREAM_BASE_URL = 'https://addon.notorrent2.workers.dev';
export const IMDB_ID_REGEX = /^tt\d+$/;
export const VALID_VIDEO_ID_REGEX = /^(tt\d+|tmdb_\d+)$/;

export type StreamMediaType = 'movie' | 'series';
export type StreamKind = 'directo' | 'torrent' | 'externo';

export interface StremioRawStream {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  behaviorHints?: {
    notWebReady?: boolean;
    bingeGroup?: string;
    filename?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface StremioStreamsResponse {
  streams?: StremioRawStream[];
}

export interface ParsedStream {
  id: string;
  kind: StreamKind;
  name: string;
  title: string;
  url?: string;
  infoHash?: string;
  server: string;
  playerHint?: string;
  resolution: string;
  resolutionRank: number;
  languageGroup: 'latino' | 'castellano' | 'dual' | 'original' | 'other';
  languageFlag: string;
  languageLabel: string;
  isFree: boolean;
  freeLabel: 'NEW FREE' | 'FREE' | null;
  isTrial: boolean;
  isHls: boolean;
  notWebReady: boolean;
  /** Addon Stremio que entregó esta fuente. */
  addonId?: string;
  addonLabel?: string;
}

export interface StreamsResult {
  endpointUrl: string;
  directStreams: ParsedStream[];
  torrentStreams: ParsedStream[];
  externalNotices: ParsedStream[];
  allStreams: ParsedStream[];
  /** Addons que respondieron mal en esta consulta (se reintentan al recargar). */
  failedAddons?: string[];
}

export class StreamFetchError extends Error {
  readonly kind: 'cors' | 'http' | 'invalid-id';
  readonly status?: number;
  readonly endpointUrl?: string;

  constructor(
    kind: 'cors' | 'http' | 'invalid-id',
    message: string,
    endpointUrl?: string,
    status?: number
  ) {
    super(message);
    this.name = 'StreamFetchError';
    this.kind = kind;
    this.endpointUrl = endpointUrl;
    this.status = status;
  }
}

interface StreamCacheEntry {
  result: StreamsResult;
  storedAt: number;
  expiresAt: number;
}

/** Resultado con fuentes: se reutiliza mientras dure la ventana. */
export const STREAM_CACHE_TTL_MS = 10 * 60 * 1000;
/** Resultado vacío: se guarda menos tiempo para no repetir redes caídas. */
export const STREAM_EMPTY_CACHE_TTL_MS = 60 * 1000;

const streamCache = new Map<string, StreamCacheEntry>();
const inFlightStreams = new Map<string, Promise<StreamsResult>>();

export function isStreamCacheFresh(
  entry: StreamCacheEntry,
  now: number = Date.now()
): boolean {
  return entry.expiresAt > now;
}

export function clearStreamCache(): void {
  streamCache.clear();
  inFlightStreams.clear();
}

export function buildStreamEndpointUrl(
  mediaType: StreamMediaType,
  externalId: string,
  season?: number,
  episode?: number,
  baseUrl: string = STREAM_BASE_URL
): string {
  const cleanId = externalId.trim();
  if (!VALID_VIDEO_ID_REGEX.test(cleanId)) {
    throw new StreamFetchError(
      'invalid-id',
      `El identificador "${externalId}" no es un IMDb/TMDB ID válido.`
    );
  }

  let videoId = cleanId;
  if (mediaType === 'series') {
    const s = Number.isInteger(season) && (season ?? 0) > 0 ? season : 1;
    const e = Number.isInteger(episode) && (episode ?? 0) > 0 ? episode : 1;
    videoId = `${cleanId}:${s}:${e}`;
  }

  const encodedId = encodeURIComponent(videoId).replace(/%3A/g, ':');
  const base = baseUrl.replace(/\/+$/, '').replace(/\/manifest\.json$/i, '');
  return `${base}/stream/${mediaType}/${encodedId}.json`;
}

export interface StreamAddon {
  id: string;
  label: string;
  baseUrl: string;
  builtin: boolean;
}

/**
 * Addons que se consultan por defecto, en orden de prioridad de resultados.
 * Primero los que entregan archivo directo (m3u8/mp4) y después los índice
 * de torrents que necesitan debrid para reproducirse en el navegador.
 */
export const BUILTIN_STREAM_ADDONS: readonly StreamAddon[] = [
  {
    id: 'notorrent',
    label: 'NoTorrent',
    baseUrl: STREAM_BASE_URL,
    builtin: true,
  },
  {
    id: 'watchhub',
    label: 'WatchHub',
    baseUrl: 'https://watchhub.strem.io',
    builtin: true,
  },
  {
    id: 'torrentio',
    label: 'Torrentio',
    baseUrl: 'https://torrentio.strem.fun',
    builtin: true,
  },
  {
    id: 'torrentsdb',
    label: 'TorrentsDB',
    baseUrl: 'https://torrentsdb.com',
    builtin: true,
  },
  {
    id: 'comet',
    label: 'Comet',
    baseUrl: 'https://comet.elfhosted.com',
    builtin: true,
  },
  {
    id: 'mediafusion',
    label: 'MediaFusion',
    baseUrl: 'https://mediafusion.elfhosted.com',
    builtin: true,
  },
  {
    id: 'jackettio',
    label: 'Jackettio',
    baseUrl: 'https://jackettio.elfhosted.com',
    builtin: true,
  },
  {
    id: 'stremio-jackett',
    label: 'Stremio Jackett',
    baseUrl: 'https://stremio-jackett.elfhosted.com',
    builtin: true,
  },
  {
    id: 'aiostreams',
    label: 'AIOStreams',
    baseUrl: 'https://aiostreams.elfhosted.com',
    builtin: true,
  },
  {
    id: 'knightcrawler',
    label: 'Knightcrawler',
    baseUrl: 'https://knightcrawler.elfhosted.com',
    builtin: true,
  },
  {
    id: 'annatar',
    label: 'Annatar',
    baseUrl: 'https://annatar.elfhosted.com',
    builtin: true,
  },
  {
    id: 'peerflix',
    label: 'Peerflix',
    baseUrl: 'https://peerflix.elfhosted.com',
    builtin: true,
  },
] as const;

const CUSTOM_ADDONS_KEY = 'cineflux_stream_addons';

export function normalizeAddonBaseUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const path = parsed.pathname.replace(/\/+$/, '');
  const withoutManifest = path.replace(/\/manifest\.json$/i, '');
  return `${parsed.origin}${withoutManifest}`;
}

function addonLabelFromUrl(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.replace(/^www\./, '');
    return host;
  } catch {
    return baseUrl;
  }
}

function readCustomAddons(): StreamAddon[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_ADDONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ baseUrl?: string }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeAddonBaseUrl(String(item?.baseUrl ?? '')))
      .filter((base): base is string => Boolean(base))
      .map((base) => ({
        id: `custom:${base}`,
        label: addonLabelFromUrl(base),
        baseUrl: base,
        builtin: false,
      }));
  } catch {
    return [];
  }
}

function writeCustomAddons(addons: StreamAddon[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      CUSTOM_ADDONS_KEY,
      JSON.stringify(addons.filter((a) => !a.builtin).map((a) => ({ baseUrl: a.baseUrl })))
    );
  } catch {
    // Sin almacenamiento disponible: los addons quedan sólo en memoria.
  }
}

/** Addons activos: los de fábrica más los que agregó el perfil. */
export function getStreamAddons(): StreamAddon[] {
  return [...BUILTIN_STREAM_ADDONS, ...readCustomAddons()];
}

/** Agrega un addon por URL de manifest. Devuelve null si la URL no sirve. */
export function addStreamAddon(rawUrl: string): StreamAddon[] | null {
  const base = normalizeAddonBaseUrl(rawUrl);
  if (!base) return null;
  const current = getStreamAddons();
  if (current.some((a) => a.baseUrl === base)) return current;
  const next = [
    ...current,
    {
      id: `custom:${base}`,
      label: addonLabelFromUrl(base),
      baseUrl: base,
      builtin: false,
    },
  ];
  writeCustomAddons(next);
  return next;
}

export function removeStreamAddon(id: string): StreamAddon[] {
  const next = getStreamAddons().filter((a) => a.id !== id || a.builtin);
  writeCustomAddons(next);
  return next;
}

function detectLanguage(text: string): {
  group: ParsedStream['languageGroup'];
  flag: string;
  label: string;
} {
  if (text.includes('\u{1F1F2}\u{1F1FD}') || /\blatino\b/i.test(text)) {
    return { group: 'latino', flag: 'LAT', label: 'Audio Latino' };
  }
  if (
    text.includes('\u{1F1EA}\u{1F1F8}') ||
    /\bcastellano\b|\bespa[ñn]ol\b/i.test(text)
  ) {
    return { group: 'castellano', flag: 'ESP', label: 'Audio Castellano' };
  }
  if (/\bdual(\s+(audio|latino))?\b/i.test(text)) {
    return { group: 'dual', flag: 'DUAL', label: 'Audio Dual (Español + Original)' };
  }
  if (
    text.includes('\u{1F310}') ||
    /\boriginal\b|\benglish\b|\bingl[eé]s\b|\bvose\b|\bsubtitulad[oa]\b/i.test(text)
  ) {
    return { group: 'original', flag: 'ORG', label: 'Audio Original' };
  }
  if (text.includes('\u{1F1F9}\u{1F1F7}') || /t[uü]rk[cç]e/i.test(text)) {
    return { group: 'other', flag: 'TR', label: 'Türkçe Ses' };
  }
  const flagMatch = text.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  if (flagMatch) {
    return { group: 'other', flag: 'INT', label: 'Otro idioma' };
  }
  return { group: 'other', flag: 'MULTI', label: 'Multi' };
}

function detectResolution(text: string): { label: string; rank: number } {
  if (/4k|2160p/i.test(text)) return { label: '4K', rank: 4 };
  if (/1080p/i.test(text)) return { label: '1080p', rank: 3 };
  if (/720p/i.test(text)) return { label: '720p', rank: 2 };
  if (/480p|360p/i.test(text)) return { label: '480p', rank: 1 };
  return { label: 'HD', rank: 0 };
}

function detectPlayerHint(name: string): string | undefined {
  const match = name.match(/\b(MPV Player|VLC Player|Web Player|ExoPlayer)\b/i);
  return match ? match[1] : undefined;
}

const SERVER_ALIASES: Record<string, string> = {
  'new premium': 'Premium',
  'premium hd': 'Premium',
  notorrent: 'Notorrent',
};

function normalizeServer(rawName: string): string {
  const collapsed = rawName
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|·•]+|[\s\-–—|·•]+$/g, '')
    .trim();
  if (!collapsed) return '';
  const alias = SERVER_ALIASES[collapsed.toLowerCase()];
  if (alias) return alias;
  // Nombres compuestos tipo "drop cdn" o "FASTPLAY" -> presentacion unificada
  return collapsed
    .split(' ')
    .map((word) =>
      word.length <= 3 && word === word.toUpperCase()
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
}

function detectServer(name: string, title: string): string {
  // Check explicit "<Server> - Notorrent" pattern on second line of title first
  const lines = title
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const notoMatch = line.match(/^([^-–|]+?)\s*[-–]\s*Notorrent$/i);
    if (notoMatch?.[1]) {
      return normalizeServer(notoMatch[1]);
    }
  }

  const combined = `${name} ${title}`;
  const known = [
    'VidPlay',
    'Hakunaymatata',
    'BPlay',
    'Flixer',
    'FastPlay',
    'Premium',
    'StreamWish',
    'FileMoon',
    'Uqload',
    'Voe',
    'DoodStream',
  ];
  for (const s of known) {
    if (new RegExp(`\\b${s}\\b`, 'i').test(combined)) return normalizeServer(s);
  }

  const cleanName = name
    .replace(/\[FREE\s*TRIAL\]/gi, '')
    .replace(/\[(?:NEW\s+)?FREE\]/gi, '')
    .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, '')
    .replace(/\b(4k|2160p|1080p|720p|480p|360p)\b/gi, '')
    .replace(/\b(MPV Player|VLC Player)\b/gi, '')
    .replace(/[-–|·]+/g, ' ')
    .trim();
  return normalizeServer(cleanName) || 'Notorrent';
}

export function classifyAndParseStream(
  raw: StremioRawStream,
  index: number
): ParsedStream {
  const name = String(raw.name ?? '');
  const title = String(raw.title ?? raw.description ?? '');
  const combined = `${name}\n${title}`;

  let kind: StreamKind = 'externo';
  if (typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url.trim())) {
    kind = 'directo';
  } else if (typeof raw.infoHash === 'string' && raw.infoHash.trim().length > 0) {
    kind = 'torrent';
  }

  const isTrial = /\[FREE\s*TRIAL\]/i.test(combined);
  const hasNewFree = !isTrial && /\[NEW\s+FREE\]/i.test(combined);
  const hasFree = !isTrial && /\[(?:NEW\s+)?FREE\]/i.test(combined);
  const freeLabel: ParsedStream['freeLabel'] = hasNewFree
    ? 'NEW FREE'
    : hasFree
      ? 'FREE'
      : null;

  const lang = detectLanguage(combined);
  const res = detectResolution(combined);
  const server = detectServer(name, title);
  const playerHint = detectPlayerHint(name);

  const url = kind === 'directo' ? raw.url!.trim() : undefined;
  const filename = String(raw.behaviorHints?.filename ?? '');
  const isHls = Boolean(
    url && (/\.m3u8(\?|$)/i.test(url) || /\bhls\b/i.test(combined))
  );
  const notWebReady = Boolean(
    raw.behaviorHints?.notWebReady ||
      (url && /\.mkv(\?|$)/i.test(url)) ||
      /\.mkv$/i.test(filename)
  );

  return {
    id: `${kind}-${index}-${server}-${res.label}`,
    kind,
    name,
    title,
    url,
    infoHash: kind === 'torrent' ? raw.infoHash!.trim() : undefined,
    server,
    playerHint,
    resolution: res.label,
    resolutionRank: res.rank,
    languageGroup: lang.group,
    languageFlag: lang.flag,
    languageLabel: lang.label,
    isFree: hasFree,
    freeLabel,
    isTrial,
    isHls,
    notWebReady,
  };
}

const LANGUAGE_PRIORITY: Record<ParsedStream['languageGroup'], number> = {
  latino: 0,
  castellano: 1,
  dual: 2,
  original: 3,
  other: 4,
};

export function sortDirectStreams(streams: ParsedStream[]): ParsedStream[] {
  return [...streams].sort((a, b) => {
    // 1. Prioritize [FREE] / [NEW FREE] ahead of [FREE TRIAL]
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;

    // 2. Non-trial before trial
    if (a.isTrial !== b.isTrial) return a.isTrial ? 1 : -1;

    // 3. Preferred language (Latino -> Castellano -> Dual -> Original -> Other)
    const langDiff =
      LANGUAGE_PRIORITY[a.languageGroup] - LANGUAGE_PRIORITY[b.languageGroup];
    if (langDiff !== 0) return langDiff;

    // 4. Web-ready before notWebReady
    if (a.notWebReady !== b.notWebReady) return a.notWebReady ? 1 : -1;

    // 5. Higher resolution first (4K -> 1080p -> 720p -> 480p)
    return b.resolutionRank - a.resolutionRank;
  });
}

export function parseAndOrganizeStreams(
  rawStreams: StremioRawStream[],
  addon?: { id: string; label: string }
): Omit<StreamsResult, 'endpointUrl'> {
  const allStreams = rawStreams.map((raw, idx) => {
    const parsed = classifyAndParseStream(raw, idx);
    return addon
      ? { ...parsed, addonId: addon.id, addonLabel: addon.label }
      : parsed;
  });
  const directStreams = sortDirectStreams(
    allStreams.filter((s) => s.kind === 'directo')
  );
  const torrentStreams = allStreams.filter((s) => s.kind === 'torrent');
  const externalNotices = allStreams.filter((s) => s.kind === 'externo');

  return {
    directStreams,
    torrentStreams,
    externalNotices,
    allStreams,
  };
}

export function dedupeStreams(streams: ParsedStream[]): ParsedStream[] {
  const seen = new Set<string>();
  const out: ParsedStream[] = [];
  for (const stream of streams) {
    const key = [
      stream.url ?? stream.infoHash ?? '',
      stream.resolution,
      stream.languageGroup,
      stream.server,
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(stream);
  }
  return out;
}

async function fetchAddonStreams(
  addon: StreamAddon,
  mediaType: StreamMediaType,
  externalId: string,
  season?: number,
  episode?: number
): Promise<StremioRawStream[]> {
  const url = buildStreamEndpointUrl(
    mediaType,
    externalId,
    season,
    episode,
    addon.baseUrl
  );
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new StreamFetchError(
      'http',
      `${addon.label} respondió HTTP ${response.status}`,
      url,
      response.status
    );
  }
  const data = (await response.json()) as StremioStreamsResponse;
  return Array.isArray(data?.streams) ? data.streams : [];
}

export async function getStreams(
  mediaType: StreamMediaType,
  externalId: string,
  season?: number,
  episode?: number,
  options?: { bypassCache?: boolean; addons?: StreamAddon[] }
): Promise<StreamsResult> {
  const addons = options?.addons ?? getStreamAddons();
  const endpointUrl = buildStreamEndpointUrl(
    mediaType,
    externalId,
    season,
    episode,
    addons[0]?.baseUrl ?? STREAM_BASE_URL
  );
  const cacheKey = `${endpointUrl}::${addons.map((a) => a.baseUrl).join(',')}`;

  const bypassCache = Boolean(options?.bypassCache);
  if (!bypassCache) {
    const cached = streamCache.get(cacheKey);
    if (cached && isStreamCacheFresh(cached)) return cached.result;
    if (cached) streamCache.delete(cacheKey);

    const existingFlight = inFlightStreams.get(cacheKey);
    if (existingFlight) return existingFlight;
  }

  const request = (async (): Promise<StreamsResult> => {
    const settled = await Promise.allSettled(
      addons.map((addon) =>
        fetchAddonStreams(addon, mediaType, externalId, season, episode)
      )
    );

    const merged: StremioRawStream[] = [];
    const failures: StreamFetchError[] = [];
    const failedAddons: string[] = [];
    settled.forEach((entry, index) => {
      if (entry.status === 'fulfilled') {
        const addon = addons[index];
        for (const raw of entry.value) {
          merged.push({ ...raw, __addonId: addon.id, __addonLabel: addon.label });
        }
        return;
      }
      const addon = addons[index];
      failedAddons.push(addon.label);
      const reason = entry.reason;
      failures.push(
        reason instanceof StreamFetchError
          ? reason
          : new StreamFetchError(
              'cors',
              'El navegador bloqueó la petición por CORS o no hay conexión con el servidor de fuentes.',
              endpointUrl
            )
      );
    });

    if (failures.length === addons.length && addons.length > 0) {
      throw failures[0];
    }

    const parsed = merged.map((raw, idx) => {
      const base = classifyAndParseStream(raw, idx);
      const addonId = (raw as { __addonId?: string }).__addonId;
      const addonLabel = (raw as { __addonLabel?: string }).__addonLabel;
      return addonId || addonLabel ? { ...base, addonId, addonLabel } : base;
    });

    const directStreams = dedupeStreams(
      sortDirectStreams(parsed.filter((s) => s.kind === 'directo'))
    );
    const result: StreamsResult = {
      endpointUrl,
      directStreams,
      torrentStreams: parsed.filter((s) => s.kind === 'torrent'),
      externalNotices: parsed.filter((s) => s.kind === 'externo'),
      allStreams: parsed,
      failedAddons,
    };

    const now = Date.now();
    // Si algún addon falló y no hay fuentes, no se cachea el vacío: el
    // siguiente intento debe volver a preguntar a los que estaban caídos.
    const shouldCache = result.directStreams.length > 0 || failedAddons.length === 0;
    if (shouldCache) {
      streamCache.set(cacheKey, {
        result,
        storedAt: now,
        expiresAt:
          now +
          (result.directStreams.length > 0
            ? STREAM_CACHE_TTL_MS
            : STREAM_EMPTY_CACHE_TTL_MS),
      });
    }
    return result;
  })().finally(() => {
    inFlightStreams.delete(cacheKey);
  });

  inFlightStreams.set(cacheKey, request);
  return request;
}

export interface AddonHealth {
  addon: StreamAddon;
  ok: boolean;
  detail: string;
}

/**
 * Prueba el manifest de cada addon y confirma que anuncia el recurso stream.
 * No pide fuentes de un título: mide si el addon está vivo y sirve para esto.
 */
export async function checkAddonsHealth(
  addons: StreamAddon[] = getStreamAddons()
): Promise<AddonHealth[]> {
  return Promise.all(
    addons.map(async (addon): Promise<AddonHealth> => {
      const base = addon.baseUrl.replace(/\/+$/, '');
      const manifestUrl = `${base}/manifest.json`;
      try {
        const response = await fetch(manifestUrl, {
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          return { addon, ok: false, detail: `HTTP ${response.status}` };
        }
        const raw = await response.text();
        let manifest: { name?: string; resources?: unknown[] };
        try {
          manifest = JSON.parse(raw) as { name?: string; resources?: unknown[] };
        } catch {
          return { addon, ok: false, detail: 'respuesta no es JSON' };
        }
        const names = Array.isArray(manifest.resources)
          ? manifest.resources.map((r) =>
              typeof r === 'string' ? r : String((r as { name?: string })?.name ?? '')
            )
          : [];
        if (!names.includes('stream')) {
          return { addon, ok: false, detail: 'sin recurso stream' };
        }
        return { addon, ok: true, detail: manifest.name?.trim() || 'en línea' };
      } catch {
        return { addon, ok: false, detail: 'sin conexión o CORS' };
      }
    })
  );
}
