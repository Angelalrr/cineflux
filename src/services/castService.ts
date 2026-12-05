import type { MediaItem, PlaybackTarget } from '../types/tmdb';
import { getStreams, type ParsedStream } from './streamApi';
import { fetchTvSeasonDetails, getImageUrl } from './tmdb';
import { getMediaTitle } from '../utils/mediaHelpers';

export const CAST_SDK_SCRIPT_URL =
  'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
export const DEFAULT_CAST_RECEIVER_ID = 'CC1AD845'; // chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID

export type CastLayerKind =
  | 'google-cast'
  | 'airplay'
  | 'remote-playback'
  | 'unsupported';

export interface CastQueueEpisodeMeta {
  season: number;
  episode: number;
  name: string;
  stillPath: string | null;
  streamUrl: string;
  isHls: boolean;
  server?: string;
}

export interface CastSessionSnapshot {
  sdkReady: boolean;
  availableLayer: CastLayerKind;
  isConnected: boolean;
  isConnecting: boolean;
  activeMethod: CastLayerKind | null;
  deviceName: string | null;
  mediaTitle: string | null;
  mediaSubtitle: string | null;
  currentTime: number;
  duration: number;
  isPaused: boolean;
  volumeLevel: number;
  isMuted: boolean;
  playerState: string | null;
  activeQueueSeason: number | null;
  activeQueueEpisode: number | null;
  lastError: string | null;
}

export const INITIAL_CAST_SNAPSHOT: CastSessionSnapshot = {
  sdkReady: false,
  availableLayer: 'unsupported',
  isConnected: false,
  isConnecting: false,
  activeMethod: null,
  deviceName: null,
  mediaTitle: null,
  mediaSubtitle: null,
  currentTime: 0,
  duration: 0,
  isPaused: false,
  volumeLevel: 1,
  isMuted: false,
  playerState: null,
  activeQueueSeason: null,
  activeQueueEpisode: null,
  lastError: null,
};

/* ─── Pure Helpers (Unit Tested) ─────────────────────────────────────────── */

export function isRemoteHttpUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(blob|data|file):/i.test(trimmed)) return false;
  return /^https?:\/\//i.test(trimmed);
}

export function guessCastContentType(url: string, isHls = false): string {
  if (isHls || /\.m3u8(\?|$)/i.test(url)) return 'application/x-mpegURL';
  if (/\.mkv(\?|$)/i.test(url)) return 'video/x-matroska';
  if (/\.webm(\?|$)/i.test(url)) return 'video/webm';
  if (/\.ts(\?|$)/i.test(url)) return 'video/mp2t';
  return 'video/mp4';
}

export function buildCastMediaCustomData(params: {
  tmdbId: number;
  mediaType: 'movie' | 'series';
  season?: number;
  episode?: number;
  episodeName?: string;
  server?: string;
}): Record<string, unknown> {
  return {
    tmdbId: params.tmdbId,
    mediaType: params.mediaType,
    season: params.season ?? null,
    episode: params.episode ?? null,
    episodeName: params.episodeName ?? null,
    server: params.server ?? null,
  };
}

export function pickBestCastableStream(
  streams: ParsedStream[],
  preferredStream?: ParsedStream | null
): ParsedStream | null {
  if (preferredStream && isRemoteHttpUrl(preferredStream.url)) {
    return preferredStream;
  }
  const webReady = streams.find(
    (s) => !s.notWebReady && isRemoteHttpUrl(s.url)
  );
  if (webReady) return webReady;
  return streams.find((s) => isRemoteHttpUrl(s.url)) ?? null;
}

export function detectCastEnvironmentSupport(params: {
  userAgent: string;
  hasCastSdk: boolean;
  hasAirPlayPicker: boolean;
  hasRemotePlayback: boolean;
  isSecureOrLocalhost: boolean;
}): {
  primaryLayer: CastLayerKind;
  isFirefox: boolean;
  isSafari: boolean;
} {
  const ua = params.userAgent.toLowerCase();
  const isFirefox = ua.includes('firefox') && !ua.includes('seamonkey');
  const isSafari =
    ua.includes('safari') &&
    !ua.includes('chrome') &&
    !ua.includes('crios') &&
    !ua.includes('edg') &&
    !ua.includes('android');

  if (params.hasCastSdk && params.isSecureOrLocalhost && !isFirefox) {
    return { primaryLayer: 'google-cast', isFirefox, isSafari };
  }
  if (isSafari && params.hasAirPlayPicker) {
    return { primaryLayer: 'airplay', isFirefox, isSafari };
  }
  if (params.hasRemotePlayback && params.isSecureOrLocalhost && !isFirefox) {
    return { primaryLayer: 'remote-playback', isFirefox, isSafari };
  }
  return { primaryLayer: 'unsupported', isFirefox, isSafari };
}

/* ─── Ambient Browser Cast Types ─────────────────────────────────────────── */

interface CastGlobalWindow extends Window {
  __onGCastApiAvailable?: (isAvailable: boolean) => void;
  cast?: {
    framework?: {
      CastContext: {
        getInstance: () => CastContextLike;
      };
      CastContextEventType: {
        CAST_STATE_CHANGED: string;
        SESSION_STATE_CHANGED: string;
      };
      RemotePlayer: new () => RemotePlayerLike;
      RemotePlayerController: new (
        player: RemotePlayerLike
      ) => RemotePlayerControllerLike;
      RemotePlayerEventType: {
        IS_CONNECTED_CHANGED: string;
        CURRENT_TIME_CHANGED: string;
        DURATION_CHANGED: string;
        IS_PAUSED_CHANGED: string;
        VOLUME_LEVEL_CHANGED: string;
        IS_MUTED_CHANGED: string;
        PLAYER_STATE_CHANGED: string;
        MEDIA_INFO_CHANGED: string;
        ANY_CHANGE: string;
      };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy: { ORIGIN_SCOPED: string };
      Image: new (url: string) => unknown;
      media: {
        DEFAULT_MEDIA_RECEIVER_APP_ID: string;
        MediaInfo: new (contentId: string, contentType: string) => CastMediaInfoLike;
        LoadRequest: new (mediaInfo: CastMediaInfoLike) => CastLoadRequestLike;
        MovieMediaMetadata: new () => CastMovieMetadataLike;
        TvShowMediaMetadata: new () => CastTvMetadataLike;
        QueueItem: new (mediaInfo: CastMediaInfoLike) => CastQueueItemLike;
        QueueLoadRequest: new (items: CastQueueItemLike[]) => CastQueueLoadRequestLike;
        MetadataType: {
          MOVIE: number;
          TV_SHOW: number;
        };
      };
    };
  };
}

interface CastContextLike {
  setOptions: (opts: {
    receiverApplicationId: string;
    autoJoinPolicy: string;
  }) => void;
  requestSession: () => Promise<void>;
  getCurrentSession: () => CastSessionLike | null;
  getCastState?: () => string;
  addEventListener: (type: string, cb: () => void) => void;
}

interface CastSessionLike {
  getCastDevice: () => { friendlyName?: string } | null;
  loadMedia: (request: CastLoadRequestLike) => Promise<string | void>;
  endSession: (stopCasting: boolean) => void;
  getMediaSession: () => CastMediaSessionLike | null;
  getSessionObj?: () => {
    queueLoad?: (
      req: CastQueueLoadRequestLike,
      onSuccess?: () => void,
      onError?: (err: unknown) => void
    ) => void;
  };
}

interface CastMediaSessionLike {
  currentItemId?: number;
  items?: Array<{
    itemId?: number;
    media?: {
      customData?: {
        season?: number | null;
        episode?: number | null;
        episodeName?: string | null;
      };
      metadata?: {
        title?: string;
        subtitle?: string;
      };
    };
  }>;
  queueNext?: (
    customData: unknown,
    onSuccess?: () => void,
    onError?: () => void
  ) => void;
  queuePrev?: (
    customData: unknown,
    onSuccess?: () => void,
    onError?: () => void
  ) => void;
}

interface CastMediaInfoLike {
  metadata: unknown;
  customData?: Record<string, unknown>;
}

interface CastLoadRequestLike {
  currentTime: number;
  autoplay: boolean;
}

interface CastMovieMetadataLike {
  metadataType: number;
  title: string;
  subtitle?: string;
  images: unknown[];
}

interface CastTvMetadataLike {
  metadataType: number;
  seriesTitle: string;
  title: string;
  season: number;
  episode: number;
  images: unknown[];
}

interface CastQueueItemLike {
  autoplay: boolean;
  startTime: number;
}

interface CastQueueLoadRequestLike {
  startIndex: number;
}

interface RemotePlayerLike {
  isConnected: boolean;
  currentTime: number;
  duration: number;
  isPaused: boolean;
  volumeLevel: number;
  isMuted: boolean;
  playerState: string | null;
  mediaInfo?: {
    customData?: {
      season?: number | null;
      episode?: number | null;
      episodeName?: string | null;
    };
    metadata?: {
      title?: string;
      subtitle?: string;
    };
  };
}

interface RemotePlayerControllerLike {
  playOrPause: () => void;
  seek: () => void;
  setVolumeLevel: () => void;
  muteOrUnmute: () => void;
  stop: () => void;
  addEventListener: (type: string, cb: () => void) => void;
}

interface WebKitAirPlayVideo extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
}

/* ─── CastService Singleton ──────────────────────────────────────────────── */

type SnapshotListener = (snapshot: CastSessionSnapshot) => void;

class UniversalCastService {
  private snapshot: CastSessionSnapshot = { ...INITIAL_CAST_SNAPSHOT };
  private listeners = new Set<SnapshotListener>();
  private sdkLoadPromise: Promise<boolean> | null = null;
  private remotePlayer: RemotePlayerLike | null = null;
  private remoteController: RemotePlayerControllerLike | null = null;
  private initializedGoogleCast = false;

  getSnapshot(): CastSessionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateSnapshot(partial: Partial<CastSessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private getWin(): CastGlobalWindow | null {
    if (typeof window === 'undefined') return null;
    return window as unknown as CastGlobalWindow;
  }

  detectCapabilities(videoEl?: HTMLVideoElement | null): CastLayerKind {
    const win = this.getWin();
    if (!win) return 'unsupported';

    const video = videoEl as WebKitAirPlayVideo | null | undefined;
    const isSecureOrLocalhost = Boolean(
      win.isSecureContext ||
        win.location.hostname === 'localhost' ||
        win.location.hostname === '127.0.0.1'
    );
    const hasCastSdk = Boolean(
      win.cast?.framework?.CastContext && win.chrome?.cast?.media
    );
    const hasAirPlayPicker = Boolean(
      video && typeof video.webkitShowPlaybackTargetPicker === 'function'
    );
    const hasRemotePlayback = Boolean(
      video?.remote && typeof video.remote.prompt === 'function'
    );

    const { primaryLayer } = detectCastEnvironmentSupport({
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      hasCastSdk,
      hasAirPlayPicker,
      hasRemotePlayback,
      isSecureOrLocalhost,
    });

    this.updateSnapshot({ availableLayer: primaryLayer });
    return primaryLayer;
  }

  async ensureGoogleCastSdk(): Promise<boolean> {
    const win = this.getWin();
    if (!win || typeof document === 'undefined') return false;

    const ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '').toLowerCase();
    const isFirefox = ua.includes('firefox') && !ua.includes('seamonkey');
    if (isFirefox) {
      this.detectCapabilities();
      return false;
    }

    if (win.cast?.framework?.CastContext && win.chrome?.cast?.media) {
      this.initializeGoogleCastContext();
      return true;
    }

    if (this.sdkLoadPromise) return this.sdkLoadPromise;

    this.sdkLoadPromise = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (ok) {
          this.initializeGoogleCastContext();
        } else {
          this.detectCapabilities();
        }
        resolve(ok);
      };

      const prevHandler = win.__onGCastApiAvailable;
      win.__onGCastApiAvailable = (isAvailable: boolean) => {
        try {
          prevHandler?.(isAvailable);
        } catch {
          // Ignore prior callback errors
        }
        finish(Boolean(isAvailable));
      };

      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-cineflux-cast-sdk="true"]'
      );
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = CAST_SDK_SCRIPT_URL;
        script.async = true;
        script.dataset.cinefluxCastSdk = 'true';
        script.onerror = () => finish(false);
        document.head.appendChild(script);
      }

      window.setTimeout(() => {
        if (!settled) {
          const readyNow = Boolean(
            win.cast?.framework?.CastContext && win.chrome?.cast?.media
          );
          finish(readyNow);
        }
      }, 4500);
    });

    return this.sdkLoadPromise;
  }

  private initializeGoogleCastContext(): void {
    const win = this.getWin();
    const framework = win?.cast?.framework;
    const chromeCast = win?.chrome?.cast;
    if (!framework || !chromeCast || this.initializedGoogleCast) return;

    try {
      const ctx = framework.CastContext.getInstance();
      ctx.setOptions({
        receiverApplicationId:
          chromeCast.media?.DEFAULT_MEDIA_RECEIVER_APP_ID ||
          DEFAULT_CAST_RECEIVER_ID,
        autoJoinPolicy:
          chromeCast.AutoJoinPolicy?.ORIGIN_SCOPED || 'origin_scoped',
      });

      const player = new framework.RemotePlayer();
      const controller = new framework.RemotePlayerController(player);
      this.remotePlayer = player;
      this.remoteController = controller;
      this.initializedGoogleCast = true;

      const syncFromRemotePlayer = () => {
        const currentSession = ctx.getCurrentSession();
        const deviceName =
          currentSession?.getCastDevice()?.friendlyName ||
          this.snapshot.deviceName ||
          'Televisor';

        const mediaSession = currentSession?.getMediaSession();
        let activeQueueSeason = this.snapshot.activeQueueSeason;
        let activeQueueEpisode = this.snapshot.activeQueueEpisode;
        let mediaTitle =
          player.mediaInfo?.metadata?.title ?? this.snapshot.mediaTitle;
        let mediaSubtitle =
          player.mediaInfo?.metadata?.subtitle ?? this.snapshot.mediaSubtitle;

        const customData = player.mediaInfo?.customData;
        if (customData && typeof customData.season === 'number') {
          activeQueueSeason = customData.season;
        }
        if (customData && typeof customData.episode === 'number') {
          activeQueueEpisode = customData.episode;
        }

        if (mediaSession?.items && mediaSession.currentItemId !== undefined) {
          const activeItem = mediaSession.items.find(
            (item) => item.itemId === mediaSession.currentItemId
          );
          if (activeItem?.media?.customData) {
            if (typeof activeItem.media.customData.season === 'number') {
              activeQueueSeason = activeItem.media.customData.season;
            }
            if (typeof activeItem.media.customData.episode === 'number') {
              activeQueueEpisode = activeItem.media.customData.episode;
            }
          }
          if (activeItem?.media?.metadata?.title) {
            mediaTitle = activeItem.media.metadata.title;
          }
        }

        this.updateSnapshot({
          sdkReady: true,
          availableLayer: 'google-cast',
          isConnected: Boolean(player.isConnected),
          isConnecting: false,
          activeMethod: player.isConnected ? 'google-cast' : null,
          deviceName: player.isConnected ? deviceName : null,
          mediaTitle: player.isConnected ? mediaTitle : null,
          mediaSubtitle: player.isConnected ? mediaSubtitle : null,
          currentTime: Number.isFinite(player.currentTime)
            ? player.currentTime
            : this.snapshot.currentTime,
          duration:
            Number.isFinite(player.duration) && player.duration > 0
              ? player.duration
              : this.snapshot.duration,
          isPaused: Boolean(player.isPaused),
          volumeLevel:
            typeof player.volumeLevel === 'number'
              ? player.volumeLevel
              : this.snapshot.volumeLevel,
          isMuted: Boolean(player.isMuted),
          playerState: player.playerState ?? null,
          activeQueueSeason,
          activeQueueEpisode,
        });
      };

      const evt = framework.RemotePlayerEventType;
      controller.addEventListener(evt.IS_CONNECTED_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.CURRENT_TIME_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.DURATION_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.IS_PAUSED_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.VOLUME_LEVEL_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.IS_MUTED_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.PLAYER_STATE_CHANGED, syncFromRemotePlayer);
      controller.addEventListener(evt.MEDIA_INFO_CHANGED, syncFromRemotePlayer);

      ctx.addEventListener(
        framework.CastContextEventType.SESSION_STATE_CHANGED,
        syncFromRemotePlayer
      );

      this.updateSnapshot({
        sdkReady: true,
        availableLayer: 'google-cast',
      });
    } catch {
      this.detectCapabilities();
    }
  }

  private buildGoogleCastMediaInfo(params: {
    streamUrl: string;
    isHls: boolean;
    title: string;
    subtitle?: string;
    mediaType: 'movie' | 'series';
    season?: number;
    episode?: number;
    episodeName?: string;
    imageUrl: string | null;
    tmdbId: number;
    server?: string;
  }): CastMediaInfoLike | null {
    const win = this.getWin();
    const chromeMedia = win?.chrome?.cast?.media;
    const CastImage = win?.chrome?.cast?.Image;
    if (!chromeMedia || !isRemoteHttpUrl(params.streamUrl)) return null;

    const mimeType = guessCastContentType(params.streamUrl, params.isHls);
    const mediaInfo = new chromeMedia.MediaInfo(params.streamUrl, mimeType);

    const images =
      params.imageUrl && CastImage ? [new CastImage(params.imageUrl)] : [];

    if (params.mediaType === 'series') {
      const meta = new chromeMedia.TvShowMediaMetadata();
      meta.metadataType = chromeMedia.MetadataType.TV_SHOW;
      meta.seriesTitle = params.title;
      meta.season = params.season ?? 1;
      meta.episode = params.episode ?? 1;
      meta.title =
        params.episodeName || `T${meta.season}:E${meta.episode} · ${params.title}`;
      meta.images = images;
      mediaInfo.metadata = meta;
    } else {
      const meta = new chromeMedia.MovieMediaMetadata();
      meta.metadataType = chromeMedia.MetadataType.MOVIE;
      meta.title = params.title;
      if (params.subtitle) meta.subtitle = params.subtitle;
      meta.images = images;
      mediaInfo.metadata = meta;
    }

    mediaInfo.customData = buildCastMediaCustomData({
      tmdbId: params.tmdbId,
      mediaType: params.mediaType,
      season: params.season,
      episode: params.episode,
      episodeName: params.episodeName,
      server: params.server,
    });

    return mediaInfo;
  }

  private async fetchSeriesQueueEpisodes(params: {
    item: MediaItem;
    imdbId: string | null;
    currentSeason: number;
    currentEpisode: number;
    currentStreamUrl: string;
    currentIsHls: boolean;
    currentServer?: string;
    currentEpisodeName?: string;
  }): Promise<CastQueueEpisodeMeta[]> {
    const currentEp: CastQueueEpisodeMeta = {
      season: params.currentSeason,
      episode: params.currentEpisode,
      name:
        params.currentEpisodeName ||
        `Episodio ${params.currentEpisode}`,
      stillPath: params.item.backdrop_path || params.item.poster_path,
      streamUrl: params.currentStreamUrl,
      isHls: params.currentIsHls,
      server: params.currentServer,
    };

    const queue: CastQueueEpisodeMeta[] = [currentEp];
    const extId = params.imdbId || `tmdb_${params.item.id}`;

    try {
      const seasonData = await fetchTvSeasonDetails(
        params.item.id,
        params.currentSeason
      );
      const upcomingEps = (seasonData?.episodes ?? [])
        .filter((e) => e.episode_number > params.currentEpisode)
        .sort((a, b) => a.episode_number - b.episode_number)
        .slice(0, 4);

      const resolvedUpcoming = await Promise.allSettled(
        upcomingEps.map(async (ep) => {
          const streamRes = await getStreams(
            'series',
            extId,
            params.currentSeason,
            ep.episode_number
          );
          const best = pickBestCastableStream(streamRes.directStreams);
          if (!best?.url) return null;
          return {
            season: params.currentSeason,
            episode: ep.episode_number,
            name: ep.name || `Episodio ${ep.episode_number}`,
            stillPath:
              ep.still_path ||
              params.item.backdrop_path ||
              params.item.poster_path,
            streamUrl: best.url,
            isHls: best.isHls,
            server: best.server,
          } as CastQueueEpisodeMeta;
        })
      );

      for (const res of resolvedUpcoming) {
        if (res.status === 'fulfilled' && res.value) {
          queue.push(res.value);
        }
      }
    } catch {
      // Fall back cleanly to single-episode cast if upcoming metadata fails
    }

    return queue;
  }

  async startCasting(params: {
    target: PlaybackTarget;
    remoteStreamUrl: string | null;
    isHls?: boolean;
    server?: string;
    currentTime: number;
    episodeName?: string;
    imdbId: string | null;
    videoElement: HTMLVideoElement | null;
    onBeforeNativeRemotePrompt?: () => Promise<void> | void;
  }): Promise<
    | { ok: true; method: CastLayerKind; deviceName?: string }
    | { ok: false; reason: 'unsupported' | 'cancelled' | 'no-remote-url' | 'error'; message: string }
  > {
    if (!isRemoteHttpUrl(params.remoteStreamUrl)) {
      return {
        ok: false,
        reason: 'no-remote-url',
        message:
          'Este título está usando un archivo local sin URL de red para transmitir a la TV.',
      };
    }

    const remoteUrl = params.remoteStreamUrl;
    const title = getMediaTitle(params.target.item);
    const artworkUrl = getImageUrl(
      params.target.item.backdrop_path || params.target.item.poster_path,
      'w780'
    );

    // Layer 1: Google Cast Web Sender SDK
    const castReady = await this.ensureGoogleCastSdk();
    const win = this.getWin();
    const framework = win?.cast?.framework;
    const chromeMedia = win?.chrome?.cast?.media;

    if (castReady && framework && chromeMedia) {
      try {
        this.updateSnapshot({ isConnecting: true, lastError: null });
        const ctx = framework.CastContext.getInstance();
        if (!ctx.getCurrentSession()) {
          await ctx.requestSession();
        }
        const session = ctx.getCurrentSession();
        if (!session) {
          this.updateSnapshot({ isConnecting: false });
          return {
            ok: false,
            reason: 'cancelled',
            message: 'Selección de dispositivo cancelada.',
          };
        }

        const deviceName =
          session.getCastDevice()?.friendlyName || 'Televisor';

        if (params.target.mediaType === 'series') {
          const seasonNum = params.target.season ?? 1;
          const episodeNum = params.target.episode ?? 1;
          const queueEpisodes = await this.fetchSeriesQueueEpisodes({
            item: params.target.item,
            imdbId: params.imdbId,
            currentSeason: seasonNum,
            currentEpisode: episodeNum,
            currentStreamUrl: remoteUrl,
            currentIsHls: Boolean(params.isHls),
            currentServer: params.server,
            currentEpisodeName: params.episodeName,
          });

          const sessionObj = session.getSessionObj?.();
          if (
            queueEpisodes.length > 1 &&
            sessionObj &&
            typeof sessionObj.queueLoad === 'function'
          ) {
            const queueItems = queueEpisodes
              .map((ep, idx) => {
                const epImage =
                  getImageUrl(ep.stillPath, 'w780') || artworkUrl;
                const mediaInfo = this.buildGoogleCastMediaInfo({
                  streamUrl: ep.streamUrl,
                  isHls: ep.isHls,
                  title,
                  subtitle: `T${ep.season}:E${ep.episode} · ${ep.name}`,
                  mediaType: 'series',
                  season: ep.season,
                  episode: ep.episode,
                  episodeName: ep.name,
                  imageUrl: epImage,
                  tmdbId: params.target.item.id,
                  server: ep.server,
                });
                if (!mediaInfo) return null;
                const qItem = new chromeMedia.QueueItem(mediaInfo);
                qItem.autoplay = true;
                qItem.startTime = idx === 0 ? Math.max(0, params.currentTime) : 0;
                return qItem;
              })
              .filter((q): q is CastQueueItemLike => Boolean(q));

            if (queueItems.length > 0) {
              const qReq = new chromeMedia.QueueLoadRequest(queueItems);
              qReq.startIndex = 0;
              await new Promise<void>((resolve, reject) => {
                sessionObj.queueLoad!(
                  qReq,
                  () => resolve(),
                  (err) => reject(err)
                );
              });

              this.updateSnapshot({
                isConnected: true,
                isConnecting: false,
                activeMethod: 'google-cast',
                deviceName,
                mediaTitle: title,
                mediaSubtitle: `T${seasonNum}:E${episodeNum}${params.episodeName ? ` · ${params.episodeName}` : ''}`,
                currentTime: Math.max(0, params.currentTime),
                activeQueueSeason: seasonNum,
                activeQueueEpisode: episodeNum,
                isPaused: false,
              });
              return { ok: true, method: 'google-cast', deviceName };
            }
          }
        }

        // Single Movie OR fallback single Episode
        const mediaInfo = this.buildGoogleCastMediaInfo({
          streamUrl: remoteUrl,
          isHls: Boolean(params.isHls),
          title,
          subtitle:
            params.target.mediaType === 'series'
              ? `T${params.target.season ?? 1}:E${params.target.episode ?? 1}${params.episodeName ? ` · ${params.episodeName}` : ''}`
              : params.target.subtitle,
          mediaType: params.target.mediaType,
          season: params.target.season,
          episode: params.target.episode,
          episodeName: params.episodeName,
          imageUrl: artworkUrl,
          tmdbId: params.target.item.id,
          server: params.server,
        });

        if (!mediaInfo) {
          this.updateSnapshot({ isConnecting: false });
          return {
            ok: false,
            reason: 'error',
            message: 'No se pudo preparar la fuente para Google Cast.',
          };
        }

        const loadReq = new chromeMedia.LoadRequest(mediaInfo);
        loadReq.currentTime = Math.max(0, params.currentTime);
        loadReq.autoplay = true;
        await session.loadMedia(loadReq);

        this.updateSnapshot({
          isConnected: true,
          isConnecting: false,
          activeMethod: 'google-cast',
          deviceName,
          mediaTitle: title,
          mediaSubtitle:
            params.target.mediaType === 'series'
              ? `T${params.target.season ?? 1}:E${params.target.episode ?? 1}${params.episodeName ? ` · ${params.episodeName}` : ''}`
              : params.target.subtitle ?? null,
          currentTime: Math.max(0, params.currentTime),
          activeQueueSeason: params.target.season ?? null,
          activeQueueEpisode: params.target.episode ?? null,
          isPaused: false,
        });
        return { ok: true, method: 'google-cast', deviceName };
      } catch (err) {
        this.updateSnapshot({ isConnecting: false });
        const errStr = String(err || '').toLowerCase();
        if (errStr.includes('cancel') || errStr.includes('dismiss')) {
          return {
            ok: false,
            reason: 'cancelled',
            message: 'Selección de televisor cancelada.',
          };
        }
        // Fall through silently to Layer 2 (Remote Playback / AirPlay) if Cast session unavailable
      }
    }

    // Layer 2A: Safari AirPlay Picker (always swap off blob: first)
    const video = params.videoElement as WebKitAirPlayVideo | null;
    if (video && typeof video.webkitShowPlaybackTargetPicker === 'function') {
      try {
        await params.onBeforeNativeRemotePrompt?.();
        video.webkitShowPlaybackTargetPicker();
        return { ok: true, method: 'airplay', deviceName: 'AirPlay' };
      } catch {
        return {
          ok: false,
          reason: 'cancelled',
          message: 'Selector AirPlay cancelado o sin dispositivos cercanos.',
        };
      }
    }

    // Layer 2B: W3C Remote Playback API (Chromium, only on non-blob remote URL)
    if (video?.remote && typeof video.remote.prompt === 'function') {
      try {
        await params.onBeforeNativeRemotePrompt?.();
        await video.remote.prompt();
        const isConnectedNow = video.remote.state === 'connected';
        if (isConnectedNow) {
          this.updateSnapshot({
            isConnected: true,
            isConnecting: false,
            activeMethod: 'remote-playback',
            deviceName: 'Pantalla remota',
            mediaTitle: title,
          });
        }
        return {
          ok: true,
          method: 'remote-playback',
          deviceName: 'Pantalla remota',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('abort') || msg.includes('cancel')) {
          return {
            ok: false,
            reason: 'cancelled',
            message: 'Selección de pantalla cancelada.',
          };
        }
        return {
          ok: false,
          reason: 'unsupported',
          message:
            'No hay pantallas compatibles disponibles en este navegador o red.',
        };
      }
    }

    // Layer 3: Unsupported browser/context
    this.updateSnapshot({ availableLayer: 'unsupported', isConnecting: false });
    return {
      ok: false,
      reason: 'unsupported',
      message:
        'Para transmitir a TV abre CINEFLUX en Chrome o Edge bajo http://localhost o https:// en el mismo Wi-Fi de tu televisor.',
    };
  }

  async swapStreamOnActiveCast(params: {
    target: PlaybackTarget;
    remoteStreamUrl: string;
    isHls?: boolean;
    server?: string;
    currentTime: number;
    episodeName?: string;
  }): Promise<boolean> {
    if (!this.snapshot.isConnected || this.snapshot.activeMethod !== 'google-cast') {
      return false;
    }
    const win = this.getWin();
    const ctx = win?.cast?.framework?.CastContext.getInstance();
    const session = ctx?.getCurrentSession();
    const chromeMedia = win?.chrome?.cast?.media;
    if (!session || !chromeMedia || !isRemoteHttpUrl(params.remoteStreamUrl)) {
      return false;
    }

    const title = getMediaTitle(params.target.item);
    const artworkUrl = getImageUrl(
      params.target.item.backdrop_path || params.target.item.poster_path,
      'w780'
    );
    const mediaInfo = this.buildGoogleCastMediaInfo({
      streamUrl: params.remoteStreamUrl,
      isHls: Boolean(params.isHls),
      title,
      subtitle:
        params.target.mediaType === 'series'
          ? `T${params.target.season ?? 1}:E${params.target.episode ?? 1}${params.episodeName ? ` · ${params.episodeName}` : ''}`
          : params.target.subtitle,
      mediaType: params.target.mediaType,
      season: params.target.season,
      episode: params.target.episode,
      episodeName: params.episodeName,
      imageUrl: artworkUrl,
      tmdbId: params.target.item.id,
      server: params.server,
    });
    if (!mediaInfo) return false;

    try {
      const req = new chromeMedia.LoadRequest(mediaInfo);
      req.currentTime = Math.max(0, params.currentTime);
      req.autoplay = true;
      await session.loadMedia(req);
      return true;
    } catch {
      return false;
    }
  }

  togglePlayPause(): void {
    if (this.remoteController && this.snapshot.isConnected) {
      this.remoteController.playOrPause();
    }
  }

  seekTo(timeSeconds: number): void {
    if (!this.remotePlayer || !this.remoteController || !this.snapshot.isConnected) {
      return;
    }
    const clamped = Math.max(
      0,
      this.snapshot.duration > 0
        ? Math.min(this.snapshot.duration - 1, timeSeconds)
        : timeSeconds
    );
    this.remotePlayer.currentTime = clamped;
    this.remoteController.seek();
    this.updateSnapshot({ currentTime: clamped });
  }

  seekBy(deltaSeconds: number): void {
    this.seekTo((this.remotePlayer?.currentTime ?? this.snapshot.currentTime) + deltaSeconds);
  }

  setVolume(level: number): void {
    if (!this.remotePlayer || !this.remoteController || !this.snapshot.isConnected) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, level));
    this.remotePlayer.volumeLevel = clamped;
    this.remoteController.setVolumeLevel();
    this.updateSnapshot({ volumeLevel: clamped, isMuted: clamped === 0 });
  }

  toggleMute(): void {
    if (!this.remoteController || !this.snapshot.isConnected) return;
    this.remoteController.muteOrUnmute();
  }

  queueNext(): boolean {
    const win = this.getWin();
    const session = win?.cast?.framework?.CastContext.getInstance().getCurrentSession();
    const mediaSession = session?.getMediaSession();
    if (mediaSession && typeof mediaSession.queueNext === 'function') {
      mediaSession.queueNext(null);
      return true;
    }
    return false;
  }

  queuePrev(): boolean {
    const win = this.getWin();
    const session = win?.cast?.framework?.CastContext.getInstance().getCurrentSession();
    const mediaSession = session?.getMediaSession();
    if (mediaSession && typeof mediaSession.queuePrev === 'function') {
      mediaSession.queuePrev(null);
      return true;
    }
    return false;
  }

  disconnect(): number {
    const resumeAt = this.snapshot.currentTime;
    const win = this.getWin();
    const session = win?.cast?.framework?.CastContext.getInstance().getCurrentSession();
    if (session) {
      try {
        session.endSession(true);
      } catch {
        // Ignore endSession cleanup errors
      }
    }
    this.updateSnapshot({
      isConnected: false,
      isConnecting: false,
      activeMethod: null,
      deviceName: null,
      mediaTitle: null,
      mediaSubtitle: null,
      playerState: null,
    });
    return resumeAt;
  }
}

export const castService = new UniversalCastService();
