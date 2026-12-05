import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Cast,
  Check,
  Copy,
  Download,
  ExternalLink,
  FastForward,
  Film,
  Flag,
  FolderOpen,
  Pause,
  Play,
  RefreshCw,
  Server,
  Shuffle,
  SkipForward,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaDetails, PlaybackTarget } from '../types/tmdb';
import {
  fetchImdbId,
  fetchMediaDetails,
  fetchMediaLogoPath,
  fetchTvSeasonDetails,
  getCachedMediaLogoPath,
  getImageUrl,
} from '../services/tmdb';
import {
  fetchSkipSegments,
  getActiveSkipPrompt,
  shouldShowNextEpisodeCard,
  type SkipSegments,
} from '../services/skipSegments';
import {
  addStreamAddon,
  clearStreamCache,
  getStreamAddons,
  getStreams,
  removeStreamAddon,
  StreamFetchError,
  type ParsedStream,
  type StreamAddon,
} from '../services/streamApi';
import {
  fetchWyzieVttCues,
  getStoredWyzieApiKey,
  searchWyzieSubtitles,
  setStoredWyzieApiKey,
  type WyzieSubtitleTrack,
} from '../services/subtitlesApi';
import {
  extractDominantColor,
  formatAmbientRgba,
  getFallbackAmbientColor,
  type AmbientRgb,
} from '../utils/ambientColor';
import { getMediaTitle } from '../utils/mediaHelpers';
import {
  buildVlcUrl,
  canBackgroundCacheStream,
  clampCommitSeekTime,
  clampSeekTime,
  decidePlaybackFailureAction,
  formatHhMmSs,
  formatRemainingHhMmSs,
  getNextPlaybackAttempt,
  getSafeSeekTarget,
  getUntestedDirectStream,
  shouldHealSeek,
  type PlaybackAttemptState,
  type SeekRecoveryStage,
  type SubtitleChoice,
} from '../utils/playerEngineHelpers';
import {
  findActiveSubtitleCues,
  parseSrtOrVtt,
  type SubtitleCue,
  type SubtitleSize,
} from '../utils/subtitleParser';
import {
  formatResumeToastMessage,
  shouldAutoResume,
  type SaveProgressPayload,
  type WatchProgressItem,
} from '../utils/watchProgressHelpers';
import {
  castService,
  isRemoteHttpUrl,
  type CastSessionSnapshot,
} from '../services/castService';
import {
  ControlTooltip,
  EpisodesListIcon,
  Forward10Icon,
  FullscreenIcon,
  NetflixAudioSubtitlesPopover,
  NetflixCastPopover,
  NetflixEpisodesPopover,
  NetflixReportLocalPopover,
  NetflixSpeedPopover,
  NextEpisodeIcon,
  Rewind10Icon,
  SpeedometerIcon,
  SubtitlesAudioIcon,
} from './player/NetflixPlayerControls';

// Silence mpegts.js internal console errors/logs during silent multi-engine stream probing;
// playback errors are handled gracefully via mpegts.Events.ERROR and silent stream fallback.
mpegts.LoggingControl.applyConfig({
  enableAll: false,
  enableDebug: false,
  enableVerbose: false,
  enableInfo: false,
  enableWarn: false,
  enableError: false,
});

interface NextEpisodeInfo {
  season: number;
  episode: number;
  name: string;
  still_path: string | null;
}

interface VideoPlayerModalProps {
  target: PlaybackTarget;
  logoUrl?: string | null;
  savedProgress?: WatchProgressItem | null;
  onSaveProgress?: (payload: SaveProgressPayload) => void;
  onTargetChange?: (nextTarget: PlaybackTarget) => void;
  onShuffleNext?: () => void;
  onClose: () => void;
  onWatchTrailer?: () => void;
}

type ActiveMenu = 'episodes' | 'audio' | 'speed' | 'report' | 'cast' | null;

export function VideoPlayerModal({
  target,
  logoUrl: logoUrlProp,
  savedProgress,
  onSaveProgress,
  onTargetChange,
  onShuffleNext,
  onClose,
  onWatchTrailer,
}: VideoPlayerModalProps) {
  const title = getMediaTitle(target.item);
  const tmdbMediaType = target.mediaType === 'series' ? 'tv' : 'movie';
  const backdropUrl = getImageUrl(
    target.item.backdrop_path || target.item.poster_path,
    'w1280'
  );
  const previewThumbUrl = getImageUrl(
    target.item.backdrop_path || target.item.poster_path,
    'w300'
  );
  const [resolvedLogoUrl, setResolvedLogoUrl] = useState<string | null>(() => {
    const provided = logoUrlProp ?? target.logoUrl;
    if (provided) return provided;
    const cachedPath = getCachedMediaLogoPath(target.item.id, tmdbMediaType);
    return cachedPath ? getImageUrl(cachedPath, 'w500') : null;
  });
  const [logoImgError, setLogoImgError] = useState(false);
  const [isPauseLogoLoaded, setIsPauseLogoLoaded] = useState(false);
  const pauseLogoRef = useRef<HTMLImageElement>(null);
  const [ambientRgb, setAmbientRgb] = useState<AmbientRgb>(() =>
    getFallbackAmbientColor(target.item.genre_ids)
  );

  useEffect(() => {
    const fallback = getFallbackAmbientColor(target.item.genre_ids);
    setAmbientRgb(fallback);
    if (!previewThumbUrl) return;
    let cancelled = false;
    extractDominantColor(previewThumbUrl, target.item.genre_ids).then((rgb) => {
      if (!cancelled) setAmbientRgb(rgb);
    });
    return () => {
      cancelled = true;
    };
  }, [previewThumbUrl, target.item.id]);

  useEffect(() => {
    const img = pauseLogoRef.current;
    if (resolvedLogoUrl && img?.complete && img.naturalWidth > 0) {
      setIsPauseLogoLoaded(true);
    } else {
      setIsPauseLogoLoaded(false);
    }
  }, [resolvedLogoUrl]);

  // Stream resolution & multi-format engine state
  const [fetchingStreams, setFetchingStreams] = useState(true);
  const [resolvedImdbId, setResolvedImdbId] = useState<string | null>(null);
  const [streams, setStreams] = useState<ParsedStream[]>([]);
  const [failedAddons, setFailedAddons] = useState<string[]>([]);
  const [activeAttempt, setActiveAttempt] = useState<PlaybackAttemptState | null>(
    null
  );
  const [hasPlayableStream, setHasPlayableStream] = useState(false);
  const [allSourcesExhausted, setAllSourcesExhausted] = useState(false);
  const [onlyFreeFilter, setOnlyFreeFilter] = useState(false);

  const [fetchError, setFetchError] = useState<{
    kind: 'cors' | 'http' | 'no-imdb' | 'no-streams';
    message: string;
    endpointUrl?: string;
  } | null>(null);

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Netflix HUD & Playback Controls State
  const [isPlaying, setIsPlaying] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [pausedIdle, setPausedIdle] = useState(false);
  const [isHoveringHud, setIsHoveringHud] = useState(false);
  const [activeMenu, setActiveMenu] = useState<ActiveMenu>(null);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [volumeHover, setVolumeHover] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [subtitleChoice, setSubtitleChoice] = useState<SubtitleChoice>('off');
  const [hasTextTracks, setHasTextTracks] = useState(false);
  const [wyzieApiKey, setWyzieApiKey] = useState<string>(() =>
    getStoredWyzieApiKey()
  );
  const [wyzieTracks, setWyzieTracks] = useState<WyzieSubtitleTrack[]>([]);
  const [wyzieSearching, setWyzieSearching] = useState(false);
  const [wyzieError, setWyzieError] = useState<string | null>(null);
  const [wyzieLoadingTrackId, setWyzieLoadingTrackId] = useState<string | null>(
    null
  );
  const [activeWyzieTrackId, setActiveWyzieTrackId] = useState<string | null>(
    null
  );
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [externalSubActive, setExternalSubActive] = useState(false);
  const [externalSubLabel, setExternalSubLabel] = useState<string | null>(null);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>('md');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nextHoverPreview, setNextHoverPreview] = useState(false);

  // Seek bar & preview state (commit-on-release via scrubTime)
  const [currentTime, setCurrentTime] = useState(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{
    ratio: number;
    time: number;
  } | null>(null);

  // Background progressive Blob downloader & local file playback state
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blobCachePercent, setBlobCachePercent] = useState(0);
  const [isCachingBlob, setIsCachingBlob] = useState(false);
  const [localFileInfo, setLocalFileInfo] = useState<{
    name: string;
    url: string;
  } | null>(null);

  // Visual bursts (-10s, +10s, center Play/Pause)
  const [centerBurst, setCenterBurst] = useState<{
    id: number;
    kind: 'play' | 'pause';
  } | null>(null);
  const [seekBurst, setSeekBurst] = useState<{
    id: number;
    dir: 'back' | 'forward';
  } | null>(null);
  const [rewindRotating, setRewindRotating] = useState(false);
  const [forwardRotating, setForwardRotating] = useState(false);

  // Skip segments, next episode, and resume state
  const [seriesDetails, setSeriesDetails] = useState<MediaDetails | null>(null);
  const [skipSegments, setSkipSegments] = useState<SkipSegments>({});
  const [nextEpisodeInfo, setNextEpisodeInfo] = useState<NextEpisodeInfo | null>(
    null
  );
  const [currentEpisodeName, setCurrentEpisodeName] = useState<
    string | undefined
  >(undefined);
  const [currentEpisodeOverview, setCurrentEpisodeOverview] = useState<
    string | undefined
  >(undefined);
  const currentTargetKey = `${target.item.id}-${target.mediaType}-${target.season ?? 0}-${target.episode ?? 0}`;
  const [activeTargetKey, setActiveTargetKey] = useState(currentTargetKey);
  const [creditsDismissed, setCreditsDismissed] = useState(false);
  const [endedNextActive, setEndedNextActive] = useState(false);
  const [isSwappingSource, setIsSwappingSource] = useState(false);
  const [nextCountdown, setNextCountdown] = useState(5);
  const [resumeToast, setResumeToast] = useState<string | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<string | null>(null);
  const [seekRecoveryNonce, setSeekRecoveryNonce] = useState(0);
  const [addons, setAddons] = useState<StreamAddon[]>(() => getStreamAddons());

  // Universal Cast (Google Cast / AirPlay / Remote Playback) State
  const [castState, setCastState] = useState<CastSessionSnapshot>(() =>
    castService.getSnapshot()
  );
  const [castNoticeMessage, setCastNoticeMessage] = useState<string | null>(null);
  const wasCastConnectedRef = useRef(castState.isConnected);
  const castLastTimeRef = useRef(0);
  const castSaveAtRef = useRef(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const exhaustedStreamIdsRef = useRef<Set<string>>(new Set());
  const attemptTokenRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const pauseIdleTimerRef = useRef<number | null>(null);
  const pendingManualSeekRef = useRef<number | null>(null);
  const hasPlayableRef = useRef(false);
  const hasStartedRef = useRef(false);
  const lastSafeTimeRef = useRef(0);
  const playedEngineKeyRef = useRef<string | null>(null);
  const midPlayRecoveredRef = useRef(false);
  const scrubTimeRef = useRef<number | null>(null);
  const debounceSeekTimerRef = useRef<number | null>(null);
  const debounceSeekTargetRef = useRef<number | null>(null);
  const seekWatchdogTimerRef = useRef<number | null>(null);
  const seekPendingTargetRef = useRef<number | null>(null);
  const seekTriedStreamIdsRef = useRef<Set<string>>(new Set());
  const seekFreshFetchTriedRef = useRef(false);
  const seekHealingInFlightRef = useRef(false);
  const seekAnchorRef = useRef<{ time: number; atMs: number }>({
    time: 0,
    atMs: 0,
  });
  const seekInPlaceRetriesRef = useRef(0);
  const mediaProgressAtRef = useRef(0);
  const seekWatchdogRearmsRef = useRef(0);
  const runSeekAutoHealingRef = useRef<(target: number) => Promise<void>>(
    async () => {}
  );
  const activeSourceUrlRef = useRef<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const blobSourceKeyRef = useRef<string | null>(null);
  const blobDownloadAbortRef = useRef<AbortController | null>(null);
  const pendingBlobSwapRef = useRef<{
    time: number;
    play: boolean;
    rate: number;
    volume: number;
    muted: boolean;
  } | null>(null);
  const hasAutoAdvancedNextRef = useRef(false);
  const resumeToastTimerRef = useRef<number | null>(null);
  const lastSeekInfoRef = useRef<{
    fromTime: number;
    toTime: number;
    atMs: number;
    stage: SeekRecoveryStage;
  }>({
    fromTime: 0,
    toTime: 0,
    atMs: 0,
    stage: 'none',
  });

  const initialSavedRef = useRef<WatchProgressItem | null>(
    savedProgress ?? null
  );
  const hasAppliedResumeRef = useRef(false);
  const lastSavedAtRef = useRef(0);
  const latestPlaybackRef = useRef<{
    currentTime: number;
    duration: number;
    imdbId: string | null;
    episodeName?: string;
    nextEpisode: NextEpisodeInfo | null;
  }>({
    currentTime: 0,
    duration: 0,
    imdbId: null,
    episodeName: undefined,
    nextEpisode: null,
  });

  const onSaveProgressRef = useRef(onSaveProgress);
  useEffect(() => {
    onSaveProgressRef.current = onSaveProgress;
  }, [onSaveProgress]);

  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const currentStream =
    streams.find((s) => s.id === activeAttempt?.streamId) ?? streams[0] ?? null;
  const remoteStreamUrl = isRemoteHttpUrl(currentStream?.url)
    ? currentStream!.url!
    : null;

  const flushSaveProgress = useCallback(
    (overrideTime?: number, overrideDuration?: number) => {
      const saveFn = onSaveProgressRef.current;
      if (!saveFn) return;
      const snap = latestPlaybackRef.current;
      const t = overrideTime ?? snap.currentTime;
      const d = overrideDuration ?? snap.duration;
      if (!Number.isFinite(d) || d <= 0) return;

      const curTarget = targetRef.current;
      lastSavedAtRef.current = Date.now();
      saveFn({
        item: curTarget.item,
        imdbId: snap.imdbId,
        mediaType: curTarget.mediaType,
        currentTime: t,
        duration: d,
        season: curTarget.season,
        episode: curTarget.episode,
        episodeName: snap.episodeName,
        nextEpisode: snap.nextEpisode
          ? {
              season: snap.nextEpisode.season,
              episode: snap.nextEpisode.episode,
              episodeName: snap.nextEpisode.name,
            }
          : null,
      });
    },
    []
  );

  const showToastMessage = useCallback((msg: string, ms = 4000) => {
    setResumeToast(msg);
    if (resumeToastTimerRef.current !== null) {
      window.clearTimeout(resumeToastTimerRef.current);
    }
    resumeToastTimerRef.current = window.setTimeout(() => {
      setResumeToast(null);
      resumeToastTimerRef.current = null;
    }, ms);
  }, []);

  const clearBlobDownloadState = useCallback(() => {
    if (blobDownloadAbortRef.current) {
      blobDownloadAbortRef.current.abort();
      blobDownloadAbortRef.current = null;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    blobSourceKeyRef.current = null;
    pendingBlobSwapRef.current = null;
    setBlobUrl(null);
    setBlobCachePercent(0);
    setIsCachingBlob(false);
  }, []);

  // Flush progress and clean timers/blobs on unmount
  useEffect(() => {
    return () => {
      flushSaveProgress();
      if (debounceSeekTimerRef.current !== null) {
        window.clearTimeout(debounceSeekTimerRef.current);
      }
      if (seekWatchdogTimerRef.current !== null) {
        window.clearTimeout(seekWatchdogTimerRef.current);
      }
      if (resumeToastTimerRef.current !== null) {
        window.clearTimeout(resumeToastTimerRef.current);
      }
      clearBlobDownloadState();
      if (localFileInfo?.url) {
        URL.revokeObjectURL(localFileInfo.url);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearBlobDownloadState, flushSaveProgress]);

  const handleCloseWithSave = useCallback(() => {
    flushSaveProgress();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [flushSaveProgress, onClose]);

  // Reset activity timers (2.8s auto-hide + 3.5s pause idle screen)
  const resetActivityTimers = useCallback(() => {
    setControlsVisible(true);
    setPausedIdle(false);

    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (pauseIdleTimerRef.current !== null) {
      window.clearTimeout(pauseIdleTimerRef.current);
      pauseIdleTimerRef.current = null;
    }

    if (isPlaying && !activeMenu && !isDraggingSeek && !isDraggingVolume && !isHoveringHud) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    } else if (
      !isPlaying &&
      (hasPlayableStream || hasStartedRef.current) &&
      !activeMenu &&
      !isHoveringHud &&
      !allSourcesExhausted &&
      !fetchError
    ) {
      pauseIdleTimerRef.current = window.setTimeout(() => {
        setPausedIdle(true);
      }, 3500);
    }
  }, [
    activeMenu,
    allSourcesExhausted,
    fetchError,
    hasPlayableStream,
    isDraggingSeek,
    isDraggingVolume,
    isHoveringHud,
    isPlaying,
  ]);

  useEffect(() => {
    resetActivityTimers();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (pauseIdleTimerRef.current !== null)
        window.clearTimeout(pauseIdleTimerRef.current);
    };
  }, [resetActivityTimers]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Initialize & subscribe to Universal Cast service (bidirectional TV sync)
  useEffect(() => {
    const unsubscribe = castService.subscribe((nextSnap) => {
      setCastState(nextSnap);
    });
    castService.detectCapabilities(videoRef.current);
    void castService.ensureGoogleCastSdk().then(() => {
      castService.detectCapabilities(videoRef.current);
    });
    return unsubscribe;
  }, []);

  // Pause local <video> while Cast is active, sync progress to profile, and resume locally on disconnect
  useEffect(() => {
    const video = videoRef.current;
    if (castState.isConnected) {
      wasCastConnectedRef.current = true;
      if (video && !video.paused) {
        video.pause();
      }
      if (Number.isFinite(castState.currentTime) && castState.currentTime >= 0) {
        castLastTimeRef.current = castState.currentTime;
        setCurrentTime(castState.currentTime);
        latestPlaybackRef.current.currentTime = castState.currentTime;
      }
      if (Number.isFinite(castState.duration) && castState.duration > 0) {
        setDuration(castState.duration);
        latestPlaybackRef.current.duration = castState.duration;
      }
      setIsPlaying(!castState.isPaused);
      setVolume(castState.volumeLevel);
      setIsMuted(castState.isMuted);

      const effectiveDur =
        castState.duration > 0
          ? castState.duration
          : latestPlaybackRef.current.duration;
      if (
        !localFileInfo &&
        effectiveDur > 0 &&
        castState.currentTime >= 2 &&
        Date.now() - castSaveAtRef.current >= 4000
      ) {
        castSaveAtRef.current = Date.now();
        flushSaveProgress(castState.currentTime, effectiveDur);
      }

      // Sync episode queue jump initiated from TV remote / Google Home
      if (
        target.mediaType === 'series' &&
        onTargetChange &&
        typeof castState.activeQueueSeason === 'number' &&
        typeof castState.activeQueueEpisode === 'number' &&
        (castState.activeQueueSeason !== (target.season ?? 1) ||
          castState.activeQueueEpisode !== (target.episode ?? 1))
      ) {
        onTargetChange({
          item: target.item,
          mediaType: 'series',
          season: castState.activeQueueSeason,
          episode: castState.activeQueueEpisode,
          subtitle: `T${castState.activeQueueSeason}:E${castState.activeQueueEpisode}`,
        });
      }
    } else if (wasCastConnectedRef.current) {
      wasCastConnectedRef.current = false;
      const resumePos = Math.max(0, castLastTimeRef.current);
      if (video && resumePos > 0.5) {
        if (video.readyState >= 1) {
          video.currentTime = resumePos;
          void video.play().catch(() => {});
        } else {
          pendingManualSeekRef.current = resumePos;
        }
      }
    }
  }, [
    castState,
    flushSaveProgress,
    localFileInfo,
    onTargetChange,
    target.episode,
    target.item,
    target.mediaType,
    target.season,
  ]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // Fetch streams, IMDb ID, skip timestamps, and next episode metadata
  useEffect(() => {
    let cancelled = false;
    attemptTokenRef.current += 1;
    const existingVideo = videoRef.current;
    if (existingVideo && existingVideo.currentSrc) {
      try {
        existingVideo.pause();
        existingVideo.removeAttribute('src');
        existingVideo.load();
      } catch {
        // Ignore media reset errors
      }
    }
    setFetchingStreams(true);
    setFetchError(null);
    setAllSourcesExhausted(false);
    setHasPlayableStream(false);
    hasPlayableRef.current = false;
    hasStartedRef.current = false;
    lastSafeTimeRef.current = 0;
    setStreams([]);
    setActiveAttempt(null);
    setActiveMenu(null);
    setSkipSegments({});
    setNextEpisodeInfo(null);
    setCurrentEpisodeName(undefined);
    setCurrentEpisodeOverview(undefined);
    setCreditsDismissed(false);
    setEndedNextActive(false);
    setIsSwappingSource(false);
    setNextCountdown(5);
    hasAutoAdvancedNextRef.current = false;
    setWyzieTracks([]);
    setWyzieError(null);
    setWyzieLoadingTrackId(null);
    setActiveWyzieTrackId(null);
    setSubtitleCues([]);
    setExternalSubActive(false);
    setExternalSubLabel(null);
    setCurrentTime(0);
    setScrubTime(null);
    scrubTimeRef.current = null;
    setDuration(0);
    setBufferedEnd(0);
    setIsPlaying(false);
    setActiveTargetKey(currentTargetKey);
    setLocalFileInfo((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    clearBlobDownloadState();

    hasAppliedResumeRef.current = false;
    initialSavedRef.current = savedProgress ?? null;
    exhaustedStreamIdsRef.current = new Set();
    seekTriedStreamIdsRef.current = new Set();
    seekFreshFetchTriedRef.current = false;
    seekHealingInFlightRef.current = false;
    seekInPlaceRetriesRef.current = 0;
    seekAnchorRef.current = { time: 0, atMs: 0 };
    seekPendingTargetRef.current = null;
    if (seekWatchdogTimerRef.current !== null) {
      window.clearTimeout(seekWatchdogTimerRef.current);
      seekWatchdogTimerRef.current = null;
    }
    if (debounceSeekTimerRef.current !== null) {
      window.clearTimeout(debounceSeekTimerRef.current);
      debounceSeekTimerRef.current = null;
    }
    debounceSeekTargetRef.current = null;
    pendingManualSeekRef.current = null;
    playedEngineKeyRef.current = null;
    midPlayRecoveredRef.current = false;
    activeSourceUrlRef.current = null;
    lastSeekInfoRef.current = {
      fromTime: 0,
      toTime: 0,
      atMs: 0,
      stage: 'none',
    };

    latestPlaybackRef.current = {
      currentTime: 0,
      duration: 0,
      imdbId: null,
      episodeName: undefined,
      nextEpisode: null,
    };

    const tmdbType = target.mediaType === 'series' ? 'tv' : 'movie';
    const currentSeason = target.season ?? 1;
    const currentEpisode = target.episode ?? 1;

    const providedLogo = logoUrlProp ?? target.logoUrl ?? null;
    const cachedLogoPath = getCachedMediaLogoPath(target.item.id, tmdbType);
    setLogoImgError(false);
    setResolvedLogoUrl(
      providedLogo || (cachedLogoPath ? getImageUrl(cachedLogoPath, 'w500') : null)
    );

    if (!providedLogo && cachedLogoPath === undefined) {
      void fetchMediaLogoPath(target.item.id, tmdbType)
        .then((path) => {
          if (!cancelled) {
            setResolvedLogoUrl(path ? getImageUrl(path, 'w500') : null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResolvedLogoUrl(null);
          }
        });
    }

    if (target.mediaType === 'series') {
      (async () => {
        try {
          const [details, seasonData] = await Promise.all([
            fetchMediaDetails(target.item.id, 'tv').catch(() => null),
            fetchTvSeasonDetails(target.item.id, currentSeason).catch(() => null),
          ]);
          if (cancelled) return;
          if (details) setSeriesDetails(details);

          const eps = seasonData?.episodes ?? [];
          const currentEpObj = eps.find(
            (e) => e.episode_number === currentEpisode
          );
          if (currentEpObj?.name) {
            setCurrentEpisodeName(currentEpObj.name);
            setCurrentEpisodeOverview(currentEpObj.overview);
            latestPlaybackRef.current.episodeName = currentEpObj.name;
          }

          const sameSeasonNext = eps.find(
            (e) => e.episode_number === currentEpisode + 1
          );
          if (sameSeasonNext) {
            const nextInfo: NextEpisodeInfo = {
              season: currentSeason,
              episode: sameSeasonNext.episode_number,
              name: sameSeasonNext.name,
              still_path: sameSeasonNext.still_path,
            };
            setNextEpisodeInfo(nextInfo);
            latestPlaybackRef.current.nextEpisode = nextInfo;
            return;
          }

          const validSeasons = (details?.seasons ?? [])
            .filter((s) => s.season_number > 0)
            .sort((a, b) => a.season_number - b.season_number);
          const nextSeason = validSeasons.find(
            (s) => s.season_number > currentSeason
          );
          if (nextSeason) {
            const nextSeasonData = await fetchTvSeasonDetails(
              target.item.id,
              nextSeason.season_number
            ).catch(() => null);
            if (cancelled) return;
            const firstNextEp = nextSeasonData?.episodes?.[0];
            if (firstNextEp) {
              const nextInfo: NextEpisodeInfo = {
                season: nextSeason.season_number,
                episode: firstNextEp.episode_number,
                name: firstNextEp.name,
                still_path: firstNextEp.still_path,
              };
              setNextEpisodeInfo(nextInfo);
              latestPlaybackRef.current.nextEpisode = nextInfo;
            }
          }
        } catch {
          // Optional next episode metadata failed cleanly
        }
      })();
    }

    (async () => {
      const imdbId = await fetchImdbId(target.item.id, tmdbType);
      if (cancelled) return;

      const resolvedExternalId = imdbId || `tmdb_${target.item.id}`;
      setResolvedImdbId(resolvedExternalId);
      latestPlaybackRef.current.imdbId = imdbId;

      // Real Skip Segments API lookup (TheIntroDB v4 + IntroDB fallback)
      void fetchSkipSegments({
        tmdbId: target.item.id,
        imdbId,
        mediaType: target.mediaType,
        season: target.season,
        episode: target.episode,
      }).then((segments) => {
        if (!cancelled) {
          setSkipSegments(segments);
        }
      });

      try {
        const result = await getStreams(
          target.mediaType,
          resolvedExternalId,
          target.season,
          target.episode,
          { addons }
        );
        if (cancelled) return;

        if (result.directStreams.length === 0) {
          setFailedAddons(result.failedAddons ?? []);
          setFetchError({
            kind: 'no-streams',
            endpointUrl: result.endpointUrl,
            message:
              'No se encontraron enlaces directos reproducibles para este título o episodio.',
          });
        } else {
          setStreams(result.directStreams);
          setFailedAddons(result.failedAddons ?? []);
          setActiveAttempt({
            streamId: result.directStreams[0].id,
            engine: 'native',
          });
        }
        setFetchingStreams(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof StreamFetchError) {
          setFetchError({
            kind: err.kind === 'cors' ? 'cors' : 'http',
            endpointUrl: err.endpointUrl,
            message: err.message,
          });
        } else {
          setFetchError({
            kind: 'http',
            message:
              err instanceof Error
                ? err.message
                : 'No se pudo conectar con el proveedor de fuentes.',
          });
        }
        setFetchingStreams(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    addons,
    reloadNonce,
    target.episode,
    target.item.id,
    target.mediaType,
    target.season,
  ]);

  const handleAddAddon = useCallback(
    (rawUrl: string) => {
      const next = addStreamAddon(rawUrl);
      if (!next) {
        showToastMessage('Esa URL de addon no es válida (usa el manifest http/https)', 3600);
        return;
      }
      clearStreamCache();
      setAddons(next);
      showToastMessage('Addon agregado: buscando fuentes de nuevo', 2600);
    },
    [showToastMessage]
  );

  const handleRemoveAddon = useCallback((id: string) => {
    clearStreamCache();
    setAddons(removeStreamAddon(id));
  }, []);

  const clearSeekWatchdog = useCallback(() => {
    if (seekWatchdogTimerRef.current !== null) {
      window.clearTimeout(seekWatchdogTimerRef.current);
      seekWatchdogTimerRef.current = null;
    }
    seekPendingTargetRef.current = null;
  }, []);

  // Helper to tear down active media engines cleanly
  const destroyMediaEngines = useCallback(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {
        // Ignore cleanup errors
      }
      mpegtsRef.current = null;
    }
    if (video) {
      video.removeAttribute('src');
      video.load();
    }
  }, []);

  // Silent Auto-Healing whenever seeking fails or stalls > 4s after playback already started
  const runSeekAutoHealing = useCallback(
    async (failedTargetTime: number) => {
      if (seekHealingInFlightRef.current) return;
      seekHealingInFlightRef.current = true;
      clearSeekWatchdog();

      const token = attemptTokenRef.current;
      const safeRestoreTime = Math.max(0, lastSafeTimeRef.current || 0);
      if (currentStream?.id) {
        seekTriedStreamIdsRef.current.add(currentStream.id);
      }

      try {
        const video = videoRef.current;
        const buffered =
          video && video.buffered && video.buffered.length > 0
            ? video.buffered.end(video.buffered.length - 1)
            : 0;
        const needsHeal = video
          ? shouldHealSeek({
              videoError: Boolean(video.error),
              targetTime: failedTargetTime,
              currentTime: video.currentTime,
              anchorTime: seekAnchorRef.current.time,
              bufferedEnd: buffered,
              seeking: Boolean(video.seeking),
              readyState: video.readyState,
            })
          : true;

        if (!needsHeal) {
          // El salto avanzo o el buffer ya cubre el destino: seguir en la misma fuente.
          seekPendingTargetRef.current = null;
          seekInPlaceRetriesRef.current = 0;
          clearSeekWatchdog();
          if (video && video.paused) void video.play().catch(() => {});
          return;
        }

        // 1. Reintento en sitio: mismo servidor, mismo motor, un solo intento.
        //    No sirve si el elemento quedo con seeking eterno: ahi toca otra fuente.
        if (
          video &&
          !video.error &&
          !video.seeking &&
          seekInPlaceRetriesRef.current < 1
        ) {
          seekInPlaceRetriesRef.current += 1;
          seekAnchorRef.current = { time: video.currentTime, atMs: Date.now() };
          seekPendingTargetRef.current = failedTargetTime;
          lastSeekInfoRef.current = {
            ...lastSeekInfoRef.current,
            stage: 'retry-target',
          };
          video.currentTime = failedTargetTime;
          void video.play().catch(() => {});
          clearSeekWatchdog();
          seekWatchdogTimerRef.current = window.setTimeout(() => {
            void runSeekAutoHealingRef.current(failedTargetTime);
          }, 8000);
          return;
        }

        // 2. Try another untested direct stream positioned at failedTargetTime
        const nextUntested = getUntestedDirectStream(
          streams,
          seekTriedStreamIdsRef.current
        );
        if (nextUntested && nextUntested.url) {
          seekTriedStreamIdsRef.current.add(nextUntested.id);
          pendingManualSeekRef.current = failedTargetTime;
          setIsSwappingSource(true);
          setActiveAttempt({ streamId: nextUntested.id, engine: 'native' });
          return;
        }

        // 2. Single source or all tried -> fetch fresh redirect URLs bypassing cache
        if (!seekFreshFetchTriedRef.current && !localFileInfo) {
          seekFreshFetchTriedRef.current = true;
          try {
            const extId = resolvedImdbId || `tmdb_${target.item.id}`;
            const fresh = await getStreams(
              target.mediaType,
              extId,
              target.season,
              target.episode,
              { bypassCache: true }
            );
            if (attemptTokenRef.current !== token) return;

            if (fresh.directStreams.length > 0) {
              const matching =
                fresh.directStreams.find(
                  (s) =>
                    currentStream &&
                    s.server === currentStream.server &&
                    s.resolution === currentStream.resolution
                ) ?? fresh.directStreams[0];
              setStreams(fresh.directStreams);
              setFailedAddons(fresh.failedAddons ?? []);
              pendingManualSeekRef.current = failedTargetTime;
              setIsSwappingSource(true);
              setActiveAttempt({ streamId: matching.id, engine: 'native' });
              setSeekRecoveryNonce((n) => n + 1);
              return;
            }
          } catch {
            // Fall through cleanly to safe time restore
          }
        }

        // 3. Server rejects Range jumps completely -> restore lastSafeTimeRef and keep playing cleanly
        setIsSwappingSource(false);
        const restoreVideo = videoRef.current;
        if (attemptTokenRef.current === token && restoreVideo) {
          if (
            (restoreVideo.error || restoreVideo.readyState < 2) &&
            activeSourceUrlRef.current
          ) {
            pendingManualSeekRef.current = safeRestoreTime;
            restoreVideo.src = activeSourceUrlRef.current;
            restoreVideo.load();
            void restoreVideo.play().catch(() => {});
          } else {
            restoreVideo.currentTime = safeRestoreTime;
            setCurrentTime(safeRestoreTime);
            latestPlaybackRef.current.currentTime = safeRestoreTime;
            void restoreVideo.play().catch(() => {});
          }
        }
        seekInPlaceRetriesRef.current = 0;
        seekPendingTargetRef.current = null;
        clearSeekWatchdog();
        showToastMessage(
          'Este servidor bloqueó el salto directo; continuando reproducción (usa ⬇ para bajarlo)',
          4500
        );
      } finally {
        seekHealingInFlightRef.current = false;
      }
    },
    [
      clearSeekWatchdog,
      currentStream,
      localFileInfo,
      resolvedImdbId,
      showToastMessage,
      streams,
      target.episode,
      target.item.id,
      target.mediaType,
      target.season,
    ]
  );

  useEffect(() => {
    runSeekAutoHealingRef.current = runSeekAutoHealing;
  }, [runSeekAutoHealing]);

  // Advance engine ('native' -> 'hls' -> 'mpegts') or silently hop to next stream
  const advanceEngineOrStream = useCallback(
    (failedAttempt: PlaybackAttemptState, token: number) => {
      if (attemptTokenRef.current !== token) return;

      // Never show an exhausted error modal once playback has already started
      if (hasStartedRef.current) {
        const targetPos =
          seekPendingTargetRef.current ?? lastSafeTimeRef.current ?? 0;
        void runSeekAutoHealing(targetPos);
        return;
      }

      const next = getNextPlaybackAttempt(
        failedAttempt.engine,
        failedAttempt.streamId,
        streams,
        exhaustedStreamIdsRef.current
      );

      if (!next) {
        exhaustedStreamIdsRef.current.add(failedAttempt.streamId);
        setIsSwappingSource(false);
        setAllSourcesExhausted(true);
        return;
      }

      if (next.streamId !== failedAttempt.streamId) {
        exhaustedStreamIdsRef.current.add(failedAttempt.streamId);
        setHasPlayableStream(false);
        hasPlayableRef.current = false;
        // La fuente anterior dejo de ser valida: el proximo error del elemento
        // debe avanzar de verdad, no volver al ciclo de curacion de salto.
        hasStartedRef.current = false;
      }

      setActiveAttempt(next);
    },
    [runSeekAutoHealing, streams]
  );

  // Handle playback error or stall: recover in place on already-playing streams before hopping
  const handlePlaybackFailure = useCallback(
    (failedAttempt: PlaybackAttemptState, token: number) => {
      if (attemptTokenRef.current !== token) return;

      // Once video has started, seek failures route directly to silent auto-healing
      if (hasStartedRef.current) {
        const targetPos =
          seekPendingTargetRef.current ??
          lastSeekInfoRef.current.toTime ??
          lastSafeTimeRef.current ??
          0;
        void runSeekAutoHealing(targetPos);
        return;
      }

      const attemptKey = `${failedAttempt.streamId}:${failedAttempt.engine}`;
      const wasStreamPlayable = playedEngineKeyRef.current === attemptKey;
      const seekSnapshot = lastSeekInfoRef.current;
      const recentSeek =
        seekSnapshot.atMs > 0 && Date.now() - seekSnapshot.atMs < 18000;

      const decision = decidePlaybackFailureAction({
        wasStreamPlayable,
        recentSeek,
        seekStage: seekSnapshot.stage,
        fromTime: recentSeek
          ? seekSnapshot.fromTime
          : latestPlaybackRef.current.currentTime,
        toTime: seekSnapshot.toTime,
        midPlayRecovered: midPlayRecoveredRef.current,
      });

      if (
        decision.action === 'retry-target' ||
        decision.action === 'restore-from' ||
        decision.action === 'retry-current'
      ) {
        lastSeekInfoRef.current = {
          ...seekSnapshot,
          stage: decision.nextStage,
        };
        if (decision.action === 'retry-current') {
          midPlayRecoveredRef.current = true;
        }
        if (decision.action === 'restore-from') {
          showToastMessage(
            'Esta fuente no permite adelantar hasta ese punto; reanudando donde estabas',
            3800
          );
        }
        pendingManualSeekRef.current = decision.resumeTime;
        setSeekRecoveryNonce((n) => n + 1);
        return;
      }

      if (decision.resumeTime !== null) {
        pendingManualSeekRef.current = decision.resumeTime;
      }
      playedEngineKeyRef.current = null;
      midPlayRecoveredRef.current = false;
      lastSeekInfoRef.current = {
        fromTime: 0,
        toTime: 0,
        atMs: 0,
        stage: 'none',
      };
      advanceEngineOrStream(failedAttempt, token);
    },
    [advanceEngineOrStream, runSeekAutoHealing, showToastMessage]
  );

  // Triple-engine & Local File playback lifecycle
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (localFileInfo?.url) {
      const token = ++attemptTokenRef.current;
      destroyMediaEngines();
      clearBlobDownloadState();
      activeSourceUrlRef.current = localFileInfo.url;
      video.src = localFileInfo.url;
      video.playbackRate = playbackRate;
      video.volume = volume;
      video.muted = isMuted;
      void video.play().catch(() => {});

      const handleLocalError = () => {
        if (attemptTokenRef.current !== token) return;
        showToastMessage('No se pudo leer este archivo de video local.', 4000);
      };
      video.addEventListener('error', handleLocalError);
      return () => {
        video.removeEventListener('error', handleLocalError);
      };
    }

    if (!activeAttempt || allSourcesExhausted) return;

    const stream = streams.find((s) => s.id === activeAttempt.streamId);
    if (!stream?.url) return;

    const token = ++attemptTokenRef.current;
    let disposed = false;

    destroyMediaEngines();
    if (!hasStartedRef.current) {
      setHasPlayableStream(false);
      hasPlayableRef.current = false;
    }

    const streamUrl = stream.url;
    const engine = activeAttempt.engine;
    const attemptKey = `${activeAttempt.streamId}:${activeAttempt.engine}`;
    const alreadyCachedForStream =
      blobUrlRef.current && blobSourceKeyRef.current === streamUrl;
    const effectiveNativeUrl = alreadyCachedForStream
      ? blobUrlRef.current!
      : streamUrl;
    activeSourceUrlRef.current = effectiveNativeUrl;

    // Timeout guard if initial probe stalls silently before playback starts
    const stallMs =
      engine === 'native' || playedEngineKeyRef.current === attemptKey
        ? 7500
        : 4000;
    const stallTimer = window.setTimeout(() => {
      if (
        !disposed &&
        !hasPlayableRef.current &&
        !hasStartedRef.current &&
        attemptTokenRef.current === token
      ) {
        handlePlaybackFailure(activeAttempt, token);
      }
    }, stallMs);

    const handleNativeError = () => {
      if (disposed || attemptTokenRef.current !== token) return;
      if (engine === 'native' || engine === 'mpegts' || hasStartedRef.current) {
        handlePlaybackFailure(activeAttempt, token);
      }
    };

    video.addEventListener('error', handleNativeError);

    if (engine === 'native') {
      video.src = effectiveNativeUrl;
      video.playbackRate = playbackRate;
      video.volume = volume;
      video.muted = isMuted;
      if (!castService.getSnapshot().isConnected) {
        void video.play().catch(() => {});
      }
    } else if (engine === 'hls') {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          manifestLoadingMaxRetry: 0,
          levelLoadingMaxRetry: 0,
          fragLoadingMaxRetry: 2,
          manifestLoadingTimeOut: 4000,
        });
        hlsRef.current = hls;
        hls.loadSource(streamUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (disposed || attemptTokenRef.current !== token) return;
          video.playbackRate = playbackRate;
          video.volume = volume;
          video.muted = isMuted;
          void video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (disposed || attemptTokenRef.current !== token) return;
          const alreadyPlayable =
            hasStartedRef.current || playedEngineKeyRef.current === attemptKey;
          if (alreadyPlayable && data.fatal) {
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
              return;
            }
            if (hasStartedRef.current) {
              handlePlaybackFailure(activeAttempt, token);
              return;
            }
          }
          if (
            data.fatal ||
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR
          ) {
            hls.destroy();
            if (hlsRef.current === hls) hlsRef.current = null;
            handlePlaybackFailure(activeAttempt, token);
          }
        });
      } else {
        handlePlaybackFailure(activeAttempt, token);
      }
    } else if (engine === 'mpegts') {
      if (mpegts.isSupported()) {
        try {
          const player = mpegts.createPlayer(
            {
              type: 'mpegts',
              isLive: false,
              url: streamUrl,
            },
            {
              enableWorker: false,
              lazyLoad: false,
            }
          );
          mpegtsRef.current = player;
          player.attachMediaElement(video);
          player.on(mpegts.Events.ERROR, () => {
            if (!disposed && attemptTokenRef.current === token) {
              try {
                player.unload();
                player.detachMediaElement();
                player.destroy();
              } catch {
                // Ignore cleanup errors
              }
              if (mpegtsRef.current === player) mpegtsRef.current = null;
              handlePlaybackFailure(activeAttempt, token);
            }
          });
          player.load();
          video.playbackRate = playbackRate;
          video.volume = volume;
          video.muted = isMuted;
          void Promise.resolve(player.play()).catch(() => {});
        } catch {
          handlePlaybackFailure(activeAttempt, token);
        }
      } else {
        handlePlaybackFailure(activeAttempt, token);
      }
    }

    return () => {
      disposed = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener('error', handleNativeError);
      destroyMediaEngines();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeAttempt,
    allSourcesExhausted,
    clearBlobDownloadState,
    destroyMediaEngines,
    handlePlaybackFailure,
    localFileInfo,
    seekRecoveryNonce,
    streams,
  ]);

  // Silent Background Progressive Blob Downloader (instant seeking + ⬇ download)
  useEffect(() => {
    if (localFileInfo || !hasPlayableStream || !activeAttempt || !currentStream?.url) {
      return;
    }
    if (activeAttempt.engine !== 'native') return;
    if (!canBackgroundCacheStream(currentStream.url, currentStream.isHls)) return;
    if (blobSourceKeyRef.current === currentStream.url) return;

    clearBlobDownloadState();

    const streamUrl = currentStream.url;
    blobSourceKeyRef.current = streamUrl;
    const controller = new AbortController();
    blobDownloadAbortRef.current = controller;

    (async () => {
      try {
        setIsCachingBlob(true);
        const res = await fetch(streamUrl, { signal: controller.signal });
        if (!res.ok || !res.body) {
          setIsCachingBlob(false);
          return;
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
          setIsCachingBlob(false);
          return;
        }
        const contentLenHeader = res.headers.get('content-length');
        const totalBytes = contentLenHeader ? Number(contentLenHeader) : 0;
        // Skip full RAM caching if remote declares >1.5GB
        if (Number.isFinite(totalBytes) && totalBytes > 1_500_000_000) {
          controller.abort();
          setIsCachingBlob(false);
          return;
        }

        const reader = res.body.getReader();
        const chunks: BlobPart[] = [];
        let received = 0;
        let lastUiPct = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) return;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            received += value.byteLength;
            if (received > 1_500_000_000) {
              controller.abort();
              setIsCachingBlob(false);
              return;
            }
            if (totalBytes > 0) {
              const pct = Math.min(99, Math.floor((received / totalBytes) * 100));
              if (pct > lastUiPct) {
                lastUiPct = pct;
                setBlobCachePercent(pct);
              }
            }
          }
        }

        if (controller.signal.aborted) return;

        const blob = new Blob(chunks, {
          type: contentType.startsWith('video/') ? contentType : 'video/mp4',
        });
        const nextBlobUrl = URL.createObjectURL(blob);
        blobUrlRef.current = nextBlobUrl;
        setBlobUrl(nextBlobUrl);
        setBlobCachePercent(100);
        setIsCachingBlob(false);

        // Transparent swap preserving exact time, speed, volume, and playing state
        const video = videoRef.current;
        if (video && activeSourceUrlRef.current === streamUrl) {
          const resumeAt =
            video.currentTime || latestPlaybackRef.current.currentTime || 0;
          const wasPlaying = !video.paused && !video.ended;
          setIsSwappingSource(true);
          pendingBlobSwapRef.current = {
            time: resumeAt,
            play: wasPlaying,
            rate: video.playbackRate || playbackRate,
            volume: video.volume,
            muted: video.muted,
          };
          activeSourceUrlRef.current = nextBlobUrl;
          video.src = nextBlobUrl;
          video.load();
        }
      } catch {
        // Silently ignore AbortError and CORS-blocked stream fetches without console errors
        if (!controller.signal.aborted) {
          setIsCachingBlob(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeAttempt,
    clearBlobDownloadState,
    currentStream?.isHls,
    currentStream?.url,
    hasPlayableStream,
    localFileInfo,
  ]);

  // Sync volume, mute, playbackRate, and textTracks smoothly without resetting engine
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted;
  }, [volume, isMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    const tracks = video.textTracks;
    setHasTextTracks(tracks.length > 0);
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (subtitleChoice === 'off') {
        track.mode = 'disabled';
      } else {
        const lang = (track.language || '').toLowerCase();
        const label = (track.label || '').toLowerCase();
        const matchesEs =
          subtitleChoice === 'es' &&
          (lang.startsWith('es') || label.includes('espa') || label.includes('span'));
        const matchesEn =
          subtitleChoice === 'en' &&
          (lang.startsWith('en') || label.includes('engl') || label.includes('ingl'));
        track.mode = matchesEs || matchesEn ? 'showing' : 'hidden';
      }
    }
  }, [subtitleChoice, hasPlayableStream]);

  // Apply transparent blob swap, resume seek, or preserved switch seek on metadata load
  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const vidDuration = video.duration;
    if (Number.isFinite(vidDuration) && vidDuration > 0) {
      setDuration(vidDuration);
      latestPlaybackRef.current.duration = vidDuration;
    }

    if (video.textTracks) {
      setHasTextTracks(video.textTracks.length > 0);
    }

    // Priority 0: Transparent Blob swap restoration
    if (pendingBlobSwapRef.current) {
      const swap = pendingBlobSwapRef.current;
      pendingBlobSwapRef.current = null;
      const safeSwapTime = clampCommitSeekTime(
        swap.time,
        vidDuration || swap.time
      );
      video.playbackRate = swap.rate;
      video.volume = swap.volume;
      video.muted = swap.muted;
      if (safeSwapTime > 0.25) {
        video.currentTime = safeSwapTime;
        setCurrentTime(safeSwapTime);
        latestPlaybackRef.current.currentTime = safeSwapTime;
        lastSafeTimeRef.current = safeSwapTime;
      }
      setIsSwappingSource(false);
      if (swap.play) {
        void video.play().catch(() => {});
      }
      return;
    }

    // Priority 1: Preserve currentTime when manually switching source or recovering seek
    if (pendingManualSeekRef.current !== null) {
      const preserved = clampSeekTime(
        pendingManualSeekRef.current,
        vidDuration || pendingManualSeekRef.current
      );
      pendingManualSeekRef.current = null;
      if (preserved > 0.25) {
        video.currentTime = preserved;
        setCurrentTime(preserved);
        latestPlaybackRef.current.currentTime = preserved;
        if (
          seekPendingTargetRef.current !== null &&
          Math.abs(preserved - seekPendingTargetRef.current) < 1
        ) {
          // Watchdog remains armed until playback settles/plays at target
        } else {
          lastSafeTimeRef.current = preserved;
        }
      }
      return;
    }

    // Priority 2: Auto-resume saved profile timestamp
    if (hasAppliedResumeRef.current || localFileInfo) return;
    const initialSaved = initialSavedRef.current;
    if (
      initialSaved &&
      shouldAutoResume(
        initialSaved,
        target.mediaType,
        target.season,
        target.episode
      )
    ) {
      hasAppliedResumeRef.current = true;
      const safeMax =
        Number.isFinite(vidDuration) && vidDuration > 0
          ? vidDuration * 0.93
          : initialSaved.currentTime;
      const seekTarget = Math.max(0, Math.min(initialSaved.currentTime, safeMax));
      if (seekTarget > 10) {
        video.currentTime = seekTarget;
        setCurrentTime(seekTarget);
        latestPlaybackRef.current.currentTime = seekTarget;
        lastSafeTimeRef.current = seekTarget;
        showToastMessage(
          formatResumeToastMessage({
            ...initialSaved,
            currentTime: seekTarget,
          }),
          3600
        );
      }
    }
  }, [localFileInfo, showToastMessage, target.episode, target.mediaType, target.season]);

  const handleCanPlay = useCallback(() => {
    setIsSwappingSource(false);
    setHasPlayableStream(true);
    hasPlayableRef.current = true;
    hasStartedRef.current = true;
    setAllSourcesExhausted(false);
    setFetchError(null);
    if (activeAttempt) {
      playedEngineKeyRef.current = `${activeAttempt.streamId}:${activeAttempt.engine}`;
    }
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      setDuration(video.duration);
      latestPlaybackRef.current.duration = video.duration;
    }
  }, [activeAttempt]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const t = video.currentTime;
    const d = video.duration;
    mediaProgressAtRef.current = Date.now();

    if (!isDraggingSeek && Number.isFinite(t)) {
      setCurrentTime(t);
      latestPlaybackRef.current.currentTime = t;
      if (!video.seeking) {
        lastSafeTimeRef.current = t;
      }
      if (
        seekPendingTargetRef.current !== null &&
        !video.seeking &&
        Math.abs(t - seekPendingTargetRef.current) < 6 &&
        t > 0
      ) {
        clearSeekWatchdog();
        seekTriedStreamIdsRef.current.clear();
        seekFreshFetchTriedRef.current = false;
        seekInPlaceRetriesRef.current = 0;
      }
    }
    if (Number.isFinite(d) && d > 0) {
      setDuration(d);
      latestPlaybackRef.current.duration = d;
    }

    if (video.buffered && video.buffered.length > 0) {
      const end = video.buffered.end(video.buffered.length - 1);
      if (Number.isFinite(end)) setBufferedEnd(end);
    }

    if (
      !localFileInfo &&
      Number.isFinite(d) &&
      d > 0 &&
      t >= 2 &&
      Date.now() - lastSavedAtRef.current >= 4000
    ) {
      flushSaveProgress(t, d);
    }
  }, [clearSeekWatchdog, flushSaveProgress, isDraggingSeek, localFileInfo]);

  const togglePlayPause = useCallback(
    (showBurst = true) => {
      if (castState.isConnected) {
        castService.togglePlayPause();
        if (showBurst) {
          setCenterBurst({
            id: Date.now(),
            kind: castState.isPaused ? 'play' : 'pause',
          });
        }
        resetActivityTimers();
        return;
      }

      const video = videoRef.current;
      if (!video || (!hasStartedRef.current && (allSourcesExhausted || fetchError))) {
        return;
      }
      if (video.paused) {
        void video.play().catch(() => {});
        if (showBurst) {
          setCenterBurst({ id: Date.now(), kind: 'play' });
        }
      } else {
        video.pause();
        if (showBurst) {
          setCenterBurst({ id: Date.now(), kind: 'pause' });
        }
      }
      resetActivityTimers();
    },
    [allSourcesExhausted, castState.isConnected, castState.isPaused, fetchError, resetActivityTimers]
  );

  const performSeek = useCallback(
    (requestedTime: number): number => {
      if (castState.isConnected) {
        const d = castState.duration > 0 ? castState.duration : duration;
        const clamped = clampCommitSeekTime(requestedTime, d);
        castService.seekTo(clamped);
        castLastTimeRef.current = clamped;
        setCurrentTime(clamped);
        latestPlaybackRef.current.currentTime = clamped;
        return clamped;
      }

      const video = videoRef.current;
      if (!video) return 0;
      const d =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : duration;
      const fromTime = Number.isFinite(lastSafeTimeRef.current)
        ? lastSafeTimeRef.current
        : video.currentTime || 0;

      const clampedRequested = clampCommitSeekTime(requestedTime, d);

      const isBlobOrLocal = Boolean(
        localFileInfo || activeSourceUrlRef.current?.startsWith('blob:')
      );
      const seekableMaxEnd =
        !isBlobOrLocal && activeAttempt?.engine === 'native' && d > 10
          ? video.seekable && video.seekable.length > 0
            ? video.seekable.end(video.seekable.length - 1)
            : 0
          : null;

      let bufEnd = bufferedEnd;
      if (video.buffered && video.buffered.length > 0) {
        const end = video.buffered.end(video.buffered.length - 1);
        if (Number.isFinite(end)) bufEnd = end;
      }

      const { targetTime, limitedByServer } = getSafeSeekTarget({
        requestedTime: clampedRequested,
        duration: d,
        seekableMaxEnd,
        bufferedEnd: bufEnd,
      });

      if (limitedByServer) {
        showToastMessage(
          'Este servidor no permite adelantar más allá del búfer; intentando recuperar fuente...',
          3800
        );
      }

      lastSeekInfoRef.current = {
        fromTime,
        toTime: targetTime,
        atMs: Date.now(),
        stage: 'none',
      };

      // Arm seekWatchdog whenever seeking over remote stream.
      // Mientras el servidor siga mandando datos (progress/timeupdate) el
      // watchdog se re-arma: los saltos grandes tardan y no estan rotos.
      if (!isBlobOrLocal && hasStartedRef.current) {
        clearSeekWatchdog();
        seekPendingTargetRef.current = targetTime;
        seekAnchorRef.current = { time: fromTime, atMs: Date.now() };
        seekInPlaceRetriesRef.current = limitedByServer ? 1 : 0;
        seekWatchdogRearmsRef.current = 0;
        mediaProgressAtRef.current = Date.now();
        const healDelayMs = limitedByServer ? 3500 : 8000;
        const armWatchdog = (delay: number) => {
          seekWatchdogTimerRef.current = window.setTimeout(() => {
            const vid = videoRef.current;
            const bufEnd =
              vid && vid.buffered && vid.buffered.length > 0
                ? vid.buffered.end(vid.buffered.length - 1)
                : 0;
            const mediaAlive =
              Date.now() - mediaProgressAtRef.current < 6000;
            // Datos llegando o el salto ya tiene destino en buffer: seguir.
            if (mediaAlive && seekWatchdogRearmsRef.current < 5) {
              seekWatchdogRearmsRef.current += 1;
              armWatchdog(5000);
              return;
            }
            const heal = vid
              ? shouldHealSeek({
                  videoError: Boolean(vid.error),
                  targetTime,
                  currentTime: vid.currentTime,
                  anchorTime: seekAnchorRef.current.time,
                  bufferedEnd: bufEnd,
                  seeking: Boolean(vid.seeking),
                  readyState: vid.readyState,
                })
              : true;
            if (!heal) {
              // El salto si avanzo o el buffer cubre el destino: no tocar la fuente.
              seekPendingTargetRef.current = null;
              void vid?.play().catch(() => {});
              return;
            }
            void runSeekAutoHealing(
              limitedByServer ? clampedRequested : targetTime
            );
          }, delay);
        };
        armWatchdog(healDelayMs);
      }

      video.currentTime = targetTime;
      setCurrentTime(targetTime);
      latestPlaybackRef.current.currentTime = targetTime;
      return targetTime;
    },
    [
      activeAttempt?.engine,
      bufferedEnd,
      castState.duration,
      castState.isConnected,
      clearSeekWatchdog,
      duration,
      localFileInfo,
      runSeekAutoHealing,
      showToastMessage,
    ]
  );

  // Coalesce rapid ↺10 / ↻10 clicks with 180ms debounce to avoid aborted Range storms
  const seekBySeconds = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video && !castState.isConnected) return;
      const d = castState.isConnected
        ? castState.duration > 0
          ? castState.duration
          : duration
        : Number.isFinite(video?.duration) && (video?.duration ?? 0) > 0
          ? video!.duration
          : duration;
      const currentPos = castState.isConnected
        ? castState.currentTime || latestPlaybackRef.current.currentTime || 0
        : video?.currentTime || 0;
      const base =
        debounceSeekTargetRef.current !== null
          ? debounceSeekTargetRef.current
          : scrubTimeRef.current !== null
            ? scrubTimeRef.current
            : currentPos;

      const nextTarget = clampCommitSeekTime(base + delta, d);
      debounceSeekTargetRef.current = nextTarget;
      scrubTimeRef.current = nextTarget;
      setScrubTime(nextTarget);

      if (delta < 0) {
        setRewindRotating(true);
        setSeekBurst({ id: Date.now(), dir: 'back' });
        window.setTimeout(() => setRewindRotating(false), 240);
      } else {
        setForwardRotating(true);
        setSeekBurst({ id: Date.now(), dir: 'forward' });
        window.setTimeout(() => setForwardRotating(false), 240);
      }
      resetActivityTimers();

      if (debounceSeekTimerRef.current !== null) {
        window.clearTimeout(debounceSeekTimerRef.current);
      }
      debounceSeekTimerRef.current = window.setTimeout(() => {
        const commitTarget = debounceSeekTargetRef.current;
        debounceSeekTimerRef.current = null;
        debounceSeekTargetRef.current = null;
        scrubTimeRef.current = null;
        setScrubTime(null);
        if (commitTarget !== null) {
          performSeek(commitTarget);
        }
      }, 180);
    },
    [
      castState.currentTime,
      castState.duration,
      castState.isConnected,
      duration,
      performSeek,
      resetActivityTimers,
    ]
  );

  useEffect(() => {
    if (!centerBurst) return;
    const t = window.setTimeout(() => setCenterBurst(null), 480);
    return () => window.clearTimeout(t);
  }, [centerBurst]);

  useEffect(() => {
    if (!seekBurst) return;
    const t = window.setTimeout(() => setSeekBurst(null), 600);
    return () => window.clearTimeout(t);
  }, [seekBurst]);

  // Next episode navigation & countdown (clean separation so App never updates mid-render)
  const handlePlayNextEpisode = useCallback(() => {
    if (castState.isConnected && castService.queueNext()) {
      resetActivityTimers();
      return;
    }
    if (!nextEpisodeInfo || !onTargetChange) return;
    const d = latestPlaybackRef.current.duration || duration || 1800;
    flushSaveProgress(d, d);
    onTargetChange({
      item: target.item,
      mediaType: 'series',
      season: nextEpisodeInfo.season,
      episode: nextEpisodeInfo.episode,
      subtitle: `T${nextEpisodeInfo.season}:E${nextEpisodeInfo.episode} - ${nextEpisodeInfo.name}`,
    });
  }, [
    castState.isConnected,
    duration,
    flushSaveProgress,
    nextEpisodeInfo,
    onTargetChange,
    resetActivityTimers,
    target.item,
  ]);

  // Trigger Universal Cast flow (never passes blob: URLs)
  const handleCastButtonClick = useCallback(async () => {
    if (castState.isConnected) {
      setActiveMenu((m) => (m === 'cast' ? null : 'cast'));
      return;
    }

    if (localFileInfo) {
      setCastNoticeMessage(
        'Estás reproduciendo un archivo local. Elige una fuente en línea desde Audio y Subtítulos para transmitirlo a tu TV.'
      );
      setActiveMenu('cast');
      return;
    }

    if (!remoteStreamUrl) {
      setCastNoticeMessage(
        'Aún no hay una fuente de red disponible para enviar al televisor. Para transmitir por Google Cast, abre CINEFLUX en Chrome o Edge bajo http://localhost o https:// en el mismo Wi-Fi de tu TV.'
      );
      setActiveMenu('cast');
      return;
    }

    const pos =
      latestPlaybackRef.current.currentTime ||
      videoRef.current?.currentTime ||
      currentTime ||
      0;

    const result = await castService.startCasting({
      target,
      remoteStreamUrl,
      isHls: currentStream?.isHls,
      server: currentStream?.server,
      currentTime: pos,
      episodeName: currentEpisodeName,
      imdbId: resolvedImdbId,
      videoElement: videoRef.current,
      onBeforeNativeRemotePrompt: async () => {
        // Guarantee <video> uses real remote HTTP URL before AirPlay / RemotePlayback prompt
        const video = videoRef.current;
        if (video && remoteStreamUrl && video.src.startsWith('blob:')) {
          const wasPlayingNow = !video.paused && !video.ended;
          const resumeTime = video.currentTime || pos;
          pendingManualSeekRef.current = resumeTime > 0.5 ? resumeTime : null;
          activeSourceUrlRef.current = remoteStreamUrl;
          video.src = remoteStreamUrl;
          video.load();
          if (wasPlayingNow) {
            void video.play().catch(() => {});
          }
        }
      },
    });

    if (result.ok) {
      setActiveMenu(null);
      setCastNoticeMessage(null);
      showToastMessage(
        `Transmitiendo en ${result.deviceName || 'pantalla externa'}`,
        3200
      );
    } else if (result.reason === 'unsupported' || result.reason === 'no-remote-url') {
      setCastNoticeMessage(result.message);
      setActiveMenu('cast');
    } else if (result.reason === 'error') {
      setCastNoticeMessage(result.message);
      setActiveMenu('cast');
    }
  }, [
    castState.isConnected,
    currentEpisodeName,
    currentStream?.isHls,
    currentStream?.server,
    currentTime,
    localFileInfo,
    remoteStreamUrl,
    resolvedImdbId,
    showToastMessage,
    target,
  ]);

  // Register MediaSession API metadata & TV/Bluetooth/Media-key controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const ms = navigator.mediaSession;
    const epSubtitle =
      target.mediaType === 'series'
        ? `T${target.season ?? 1}:E${target.episode ?? 1}${currentEpisodeName ? ` · ${currentEpisodeName}` : ''}`
        : 'CINEFLUX';

    if (typeof window !== 'undefined' && typeof window.MediaMetadata === 'function') {
      const art = backdropUrl
        ? [
            {
              src: backdropUrl,
              sizes: '1280x720',
              type: 'image/jpeg',
            },
          ]
        : [];
      ms.metadata = new window.MediaMetadata({
        title,
        artist: epSubtitle,
        album: 'CINEFLUX',
        artwork: art,
      });
    }

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported MediaSession action in browser
      }
    };

    safeSetHandler('play', () => {
      if (castState.isConnected) {
        if (castState.isPaused) castService.togglePlayPause();
      } else {
        void videoRef.current?.play().catch(() => {});
      }
    });
    safeSetHandler('pause', () => {
      if (castState.isConnected) {
        if (!castState.isPaused) castService.togglePlayPause();
      } else {
        videoRef.current?.pause();
      }
    });
    safeSetHandler('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      seekBySeconds(-Math.abs(offset));
    });
    safeSetHandler('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      seekBySeconds(Math.abs(offset));
    });
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        performSeek(details.seekTime);
      }
    });
    safeSetHandler('nexttrack', () => {
      if (target.mediaType === 'series') {
        handlePlayNextEpisode();
      } else if (onShuffleNext) {
        onShuffleNext();
      }
    });
    safeSetHandler('previoustrack', () => {
      if (castState.isConnected && castService.queuePrev()) {
        return;
      }
      performSeek(0);
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('previoustrack', null);
    };
  }, [
    backdropUrl,
    castState.isConnected,
    castState.isPaused,
    currentEpisodeName,
    handlePlayNextEpisode,
    onShuffleNext,
    performSeek,
    seekBySeconds,
    target.episode,
    target.mediaType,
    target.season,
    title,
  ]);

  // Keyboard & Smart TV Remote shortcuts (Space/K, Left/J, Right/L, Up/Down, M, F, Esc + TV Media* keys)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeMenu) {
          setActiveMenu(null);
        } else {
          handleCloseWithSave();
        }
        return;
      }

      if (allSourcesExhausted || fetchError) {
        return;
      }

      const key = e.key.toLowerCase();
      if (
        e.code === 'Space' ||
        key === 'k' ||
        e.key === 'MediaPlayPause' ||
        e.key === 'MediaPlay' ||
        e.key === 'MediaPause'
      ) {
        // Keep Enter / Space functional for focused HUD buttons if focus is inside HUD
        if (e.code === 'Space' && document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        e.preventDefault();
        togglePlayPause(true);
      } else if (e.key === 'ArrowLeft' || key === 'j' || e.key === 'MediaRewind') {
        e.preventDefault();
        seekBySeconds(-10);
      } else if (e.key === 'ArrowRight' || key === 'l' || e.key === 'MediaFastForward') {
        e.preventDefault();
        seekBySeconds(10);
      } else if (e.key === 'MediaTrackNext') {
        e.preventDefault();
        handlePlayNextEpisode();
      } else if (e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        if (!castState.isConnected || !castService.queuePrev()) {
          performSeek(0);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIsMuted(false);
        setVolume((v) => {
          const next = Math.min(1, Math.round((v + 0.1) * 10) / 10);
          if (castState.isConnected) castService.setVolume(next);
          return next;
        });
        resetActivityTimers();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume((v) => {
          const nv = Math.max(0, Math.round((v - 0.1) * 10) / 10);
          if (nv === 0) setIsMuted(true);
          if (castState.isConnected) castService.setVolume(nv);
          return nv;
        });
        resetActivityTimers();
      } else if (key === 'm') {
        e.preventDefault();
        if (castState.isConnected) {
          castService.toggleMute();
        } else {
          setIsMuted((m) => !m);
        }
        resetActivityTimers();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    activeMenu,
    allSourcesExhausted,
    castState.isConnected,
    fetchError,
    handleCloseWithSave,
    handlePlayNextEpisode,
    performSeek,
    resetActivityTimers,
    seekBySeconds,
    toggleFullscreen,
    togglePlayPause,
  ]);

  // Seek bar & volume pointer drag (commit-on-release only)
  const computeSeekRatioFromClientX = useCallback((clientX: number) => {
    const bar = seekBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  useEffect(() => {
    if (!isDraggingSeek) return;

    const onMove = (e: PointerEvent) => {
      const ratio = computeSeekRatioFromClientX(e.clientX);
      const t = ratio * (duration || 0);
      scrubTimeRef.current = t;
      setScrubTime(t);
      setHoverSeek({ ratio, time: t });
    };

    const onUp = (e: PointerEvent) => {
      const ratio = computeSeekRatioFromClientX(e.clientX);
      const rawT = ratio * (duration || 0);
      const commitT = clampCommitSeekTime(rawT, duration || 0);
      scrubTimeRef.current = null;
      setScrubTime(null);
      setIsDraggingSeek(false);
      if (videoRef.current && Number.isFinite(commitT)) {
        performSeek(commitT);
      }
      resetActivityTimers();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    computeSeekRatioFromClientX,
    duration,
    isDraggingSeek,
    performSeek,
    resetActivityTimers,
  ]);

  const updateVolumeFromClientY = useCallback(
    (clientY: number) => {
      const track = volumeTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ratio = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
      setVolume(ratio);
      setIsMuted(ratio === 0);
      if (castState.isConnected) {
        castService.setVolume(ratio);
      }
    },
    [castState.isConnected]
  );

  useEffect(() => {
    if (!isDraggingVolume) return;

    const onMove = (e: PointerEvent) => {
      updateVolumeFromClientY(e.clientY);
    };
    const onUp = () => {
      setIsDraggingVolume(false);
      resetActivityTimers();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDraggingVolume, resetActivityTimers, updateVolumeFromClientY]);

  const displayedTime = scrubTime ?? currentTime;

  const activeSkipPrompt = getActiveSkipPrompt(
    skipSegments,
    displayedTime,
    target.mediaType
  );

  const showNextCard =
    activeTargetKey === currentTargetKey &&
    Boolean(nextEpisodeInfo) &&
    Boolean(onTargetChange) &&
    !creditsDismissed &&
    shouldShowNextEpisodeCard(
      skipSegments,
      displayedTime,
      duration,
      target.mediaType,
      {
        isSwappingSource,
        endedForNext: endedNextActive,
      }
    );

  useEffect(() => {
    if (!showNextCard) {
      setNextCountdown(5);
      hasAutoAdvancedNextRef.current = false;
      return;
    }

    const timer = window.setInterval(() => {
      setNextCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [showNextCard]);

  useEffect(() => {
    if (showNextCard && nextCountdown === 0 && !hasAutoAdvancedNextRef.current) {
      hasAutoAdvancedNextRef.current = true;
      handlePlayNextEpisode();
    }
  }, [handlePlayNextEpisode, nextCountdown, showNextCard]);

  const handleTriggerSkip = () => {
    const video = videoRef.current;
    if (!video || !activeSkipPrompt) return;

    if (activeSkipPrompt.targetTime !== null) {
      const safeTarget =
        duration > 0
          ? Math.min(activeSkipPrompt.targetTime, Math.max(0, duration - 0.5))
          : activeSkipPrompt.targetTime;
      const actual = performSeek(safeTarget);
      flushSaveProgress(actual, video.duration || duration);
    } else if (activeSkipPrompt.kind === 'credits') {
      const endTarget = duration > 2 ? duration - 1 : currentTime;
      const actual = performSeek(endTarget);
      flushSaveProgress(duration || actual, duration || actual);
    }

    const feedbackText =
      activeSkipPrompt.kind === 'recap'
        ? 'Resumen omitido'
        : activeSkipPrompt.kind === 'intro'
          ? 'Intro omitida'
          : 'Créditos omitidos';
    setSkipFeedback(feedbackText);
    window.setTimeout(() => setSkipFeedback(null), 1600);
  };

  const handleSelectManualSource = (stream: ParsedStream) => {
    const currentPos =
      castState.isConnected
        ? castState.currentTime
        : videoRef.current?.currentTime || currentTime;
    pendingManualSeekRef.current = currentPos > 1 ? currentPos : null;
    playedEngineKeyRef.current = null;
    hasStartedRef.current = false;
    midPlayRecoveredRef.current = false;
    seekTriedStreamIdsRef.current.clear();
    seekFreshFetchTriedRef.current = false;
    clearSeekWatchdog();
    clearBlobDownloadState();
    setLocalFileInfo((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    lastSeekInfoRef.current = {
      fromTime: 0,
      toTime: 0,
      atMs: 0,
      stage: 'none',
    };
    setActiveMenu(null);
    setAllSourcesExhausted(false);
    exhaustedStreamIdsRef.current = new Set();
    setIsSwappingSource(true);
    setActiveAttempt({ streamId: stream.id, engine: 'native' });

    if (castState.isConnected && isRemoteHttpUrl(stream.url)) {
      void castService
        .swapStreamOnActiveCast({
          target,
          remoteStreamUrl: stream.url,
          isHls: stream.isHls,
          server: stream.server,
          currentTime: currentPos,
          episodeName: currentEpisodeName,
        })
        .then((ok) => {
          if (ok) {
            showToastMessage(
              `Fuente cambiada en TV: ${stream.server} (${stream.resolution})`,
              2600
            );
          }
        });
    }
  };

  const handleDownloadSource = () => {
    const safeSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '');
    if (blobUrl) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${safeSlug || 'cineflux-video'}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToastMessage('Descarga guardada desde el búfer local', 2600);
      return;
    }
    if (currentStream?.url) {
      const a = document.createElement('a');
      a.href = currentStream.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = `${safeSlug || 'cineflux-video'}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (isCachingBlob) {
        showToastMessage(
          `Almacenando en búfer (${blobCachePercent}%) — abriendo descarga directa`,
          3000
        );
      }
    }
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    clearSeekWatchdog();
    clearBlobDownloadState();
    setFetchError(null);
    setAllSourcesExhausted(false);
    hasStartedRef.current = false;
    pendingManualSeekRef.current = null;
    setActiveMenu(null);
    setLocalFileInfo((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return { name: file.name, url: objUrl };
    });
    showToastMessage(`Reproduciendo archivo local: ${file.name}`, 3200);
  };

  const handleCopyUrl = async (urlToCopy: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleChangeWyzieApiKey = (nextKey: string) => {
    setWyzieApiKey(nextKey);
    setStoredWyzieApiKey(nextKey);
    if (wyzieError) setWyzieError(null);
  };

  const handleSearchWyzie = async (keyOverride?: string) => {
    const keyToUse = (keyOverride ?? wyzieApiKey).trim();
    if (!keyToUse) {
      setWyzieError('Ingresa tu API Key de Wyzie Subs para buscar.');
      return;
    }
    setStoredWyzieApiKey(keyToUse);
    setWyzieSearching(true);
    setWyzieError(null);
    try {
      const tracks = await searchWyzieSubtitles({
        imdbId: resolvedImdbId,
        tmdbId: target.item.id,
        mediaType: target.mediaType,
        season: target.season,
        episode: target.episode,
        apiKey: keyToUse,
      });
      setWyzieTracks(tracks);
      if (tracks.length === 0) {
        setWyzieError('No se encontraron subtítulos disponibles en Wyzie para este título.');
      }
    } catch (err) {
      setWyzieError(
        err instanceof Error
          ? err.message
          : 'Error al consultar Wyzie Subs.'
      );
    } finally {
      setWyzieSearching(false);
    }
  };

  const handleSelectWyzieTrack = async (track: WyzieSubtitleTrack) => {
    setWyzieLoadingTrackId(track.id);
    setWyzieError(null);
    try {
      const cues = await fetchWyzieVttCues(track.url);
      setSubtitleCues(cues);
      setExternalSubLabel(`${track.display} (${track.language.toUpperCase() || 'SUB'})`);
      setExternalSubActive(true);
      setActiveWyzieTrackId(track.id);
      setSubtitleChoice('off');
      showToastMessage(`Subtítulos activados: ${track.display}`, 2600);
    } catch (err) {
      setWyzieError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la pista seleccionada.'
      );
    } finally {
      setWyzieLoadingTrackId(null);
    }
  };

  const handleUploadSubtitleFile = async (file: File) => {
    try {
      const text = await file.text();
      const cues = parseSrtOrVtt(text);
      if (cues.length === 0) {
        setWyzieError('El archivo seleccionado no contiene subtítulos .SRT o .VTT válidos.');
        return;
      }
      setWyzieError(null);
      setSubtitleCues(cues);
      setExternalSubLabel(file.name);
      setExternalSubActive(true);
      setActiveWyzieTrackId(null);
      setSubtitleChoice('off');
      showToastMessage(`Subtítulos cargados: ${file.name} (${cues.length} líneas)`, 3000);
    } catch {
      setWyzieError('No se pudo leer el archivo de subtítulos.');
    }
  };

  const progressRatio = duration > 0 ? Math.min(1, displayedTime / duration) : 0;
  const bufferedRatio = duration > 0 ? Math.min(1, bufferedEnd / duration) : 0;
  const effectiveBufferedRatio = Math.max(bufferedRatio, blobCachePercent / 100);
  const hideHud =
    !castState.isConnected &&
    isPlaying &&
    !controlsVisible &&
    !isHoveringHud &&
    !activeMenu &&
    !isDraggingSeek &&
    !isDraggingVolume &&
    (hasPlayableStream || hasStartedRef.current) &&
    (!allSourcesExhausted || hasStartedRef.current) &&
    (!fetchError || hasStartedRef.current);

  const episodeHeading =
    target.mediaType === 'series'
      ? `T${target.season ?? 1}:E${target.episode ?? 1}${
          currentEpisodeName ? ` ${currentEpisodeName}` : ''
        }`
      : null;

  const pauseEpisodeHeading =
    target.mediaType === 'series'
      ? `T${target.season ?? 1}:E${target.episode ?? 1}${
          currentEpisodeName ? ` · ${currentEpisodeName}` : ''
        }`
      : null;

  const nextEpStillUrl = nextEpisodeInfo
    ? getImageUrl(nextEpisodeInfo.still_path, 'w300') || backdropUrl
    : null;

  const isProbingSources =
    !localFileInfo &&
    !fetchingStreams &&
    !fetchError &&
    !hasPlayableStream &&
    !hasStartedRef.current &&
    !allSourcesExhausted;

  const activeSubtitleCues = externalSubActive
    ? findActiveSubtitleCues(subtitleCues, displayedTime)
    : [];

  const subtitleTextSizeClass =
    subtitleSize === 'sm'
      ? 'text-[15px] sm:text-[18px]'
      : subtitleSize === 'lg'
        ? 'text-[22px] sm:text-[30px]'
        : 'text-[18px] sm:text-[23px]';

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Reproductor: ${title}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      onMouseMove={resetActivityTimers}
      onClick={() => {
        if (activeMenu) setActiveMenu(null);
      }}
      className={`fixed inset-0 z-[200] bg-black text-white select-none overflow-hidden ${
        hideHud ? 'cursor-none' : ''
      }`}
    >
      {/* Hidden local video file input triggered via Flag menu */}
      <input
        ref={localFileInputRef}
        type="file"
        accept="video/*,.mkv,.mp4,.webm,.ts"
        onChange={handleLocalFileChange}
        className="hidden"
      />

      {/* Subtle Safe Ambilight Glow Along Outer Letterbox Edges (never touches <video>) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-44 blur-[90px] opacity-25 z-[1]"
        style={{
          background: `radial-gradient(circle at 0% 50%, ${formatAmbientRgba(
            ambientRgb,
            0.9
          )}, transparent 75%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-44 blur-[90px] opacity-25 z-[1]"
        style={{
          background: `radial-gradient(circle at 100% 50%, ${formatAmbientRgba(
            ambientRgb,
            0.9
          )}, transparent 75%)`,
        }}
      />

      {/* Underlying HTML5 Video Element (NO native controls, NO crossOrigin, NO forced type; x-webkit-airplay enabled) */}
      <video
        ref={videoRef}
        playsInline
        x-webkit-airplay="allow"
        poster={backdropUrl ?? undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (activeMenu) {
            setActiveMenu(null);
            return;
          }
          togglePlayPause(true);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          toggleFullscreen();
        }}
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={handleCanPlay}
        onLoadedData={handleCanPlay}
        onSeeked={() => {
          const v = videoRef.current;
          if (!v) return;
          if (!v.error && v.readyState >= 2) {
            lastSafeTimeRef.current = v.currentTime;
            if (v.paused && v.readyState >= 3) {
              clearSeekWatchdog();
              seekTriedStreamIdsRef.current.clear();
              seekFreshFetchTriedRef.current = false;
            }
          }
        }}
        onPlay={() => {
          setIsPlaying(true);
          setPausedIdle(false);
        }}
        onPlaying={() => {
          setIsSwappingSource(false);
          hasStartedRef.current = true;
          setHasPlayableStream(true);
          hasPlayableRef.current = true;
          setIsPlaying(true);
          setPausedIdle(false);
          clearSeekWatchdog();
          seekTriedStreamIdsRef.current.clear();
          seekFreshFetchTriedRef.current = false;
          lastSeekInfoRef.current.stage = 'none';
          midPlayRecoveredRef.current = false;
        }}
        onPause={() => {
          setIsPlaying(false);
          const v = videoRef.current;
          if (v && !localFileInfo) flushSaveProgress(v.currentTime, v.duration);
        }}
        onTimeUpdate={handleTimeUpdate}
        onProgress={() => {
          mediaProgressAtRef.current = Date.now();
        }}
        onEnded={() => {
          if (isSwappingSource || pendingBlobSwapRef.current) return;
          setIsPlaying(false);
          const vidDur = videoRef.current?.duration || duration;
          if (vidDur > 0 && !localFileInfo) {
            flushSaveProgress(vidDur, vidDur);
          }
          if (nextEpisodeInfo && onTargetChange && !creditsDismissed) {
            setEndedNextActive(true);
            setNextCountdown(5);
          }
        }}
        className="w-full h-full object-contain bg-black focus:outline-none"
      />

      {/* Loading / Silent Multi-Engine Probe Overlay */}
      {(fetchingStreams || isProbingSources) &&
        !fetchError &&
        !allSourcesExhausted &&
        !hasStartedRef.current && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/70 pointer-events-none px-6 text-center">
          <div className="w-14 h-14 rounded-full border-[4px] border-[#E50914] border-t-transparent animate-spin" />
          <div className="space-y-1">
            <p className="text-base sm:text-lg font-bold text-white">
              {fetchingStreams
                ? 'Buscando fuentes disponibles...'
                : 'Buscando fuente compatible en el navegador...'}
            </p>
            <p className="text-xs sm:text-sm text-[#B3B3B3]">
              {fetchingStreams
                ? 'Priorizando Audio Latino y servidores [FREE]'
                : currentStream
                  ? `Probando [${currentStream.languageFlag}] ${currentStream.server} (${currentStream.resolution})`
                  : 'Preparando reproducción'}
            </p>
          </div>
        </div>
      )}

      {/* Custom HTML/CSS Subtitle Overlay (lifted cleanly above HUD when controls visible) */}
      {activeSubtitleCues.length > 0 && (
        <div
          aria-live="off"
          data-testid="subtitle-overlay"
          className={`pointer-events-none absolute inset-x-0 z-[25] flex flex-col items-center gap-1.5 px-6 text-center transition-all duration-200 ${
            hideHud ? 'bottom-10' : 'bottom-[136px]'
          }`}
        >
          {activeSubtitleCues.map((cue) => (
            <div
              key={cue.id}
              className={`max-w-[min(92vw,840px)] px-3.5 py-1 rounded-[4px] bg-black/68 text-white font-semibold leading-snug whitespace-pre-line shadow-[0_2px_10px_rgba(0,0,0,0.9)] [text-shadow:0_2px_6px_rgba(0,0,0,0.95)] ${subtitleTextSizeClass}`}
            >
              {cue.text}
            </div>
          ))}
        </div>
      )}

      {/* Initial API Fetch Error Overlay (blocked unconditionally once started) */}
      {fetchError && !hasStartedRef.current && !localFileInfo && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-6 bg-black/90">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm pointer-events-none"
            />
          )}
          <div className="relative z-10 w-full max-w-[600px] bg-[#181818]/95 border border-white/15 rounded-[6px] p-6 sm:p-8 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#E50914]/15 border border-[#E50914]/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#E50914]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-white">
                  {fetchError.kind === 'cors'
                    ? 'Bloqueo de CORS o red en el navegador'
                    : fetchError.kind === 'no-streams'
                      ? 'Sin fuentes directas disponibles'
                      : 'No se pudieron cargar las fuentes'}
                </h3>
                <p className="text-sm text-[#CCCCCC] leading-relaxed">
                  {fetchError.message}
                </p>
              </div>
            </div>

            {fetchError.endpointUrl && (
              <div className="bg-black/70 border border-white/10 rounded-[4px] p-3 space-y-1.5">
                <p className="text-[11px] uppercase tracking-wider text-[#808080] font-semibold">
                  URL consultada
                </p>
                <p className="text-xs text-[#E5E5E5] font-mono break-all select-all">
                  {fetchError.endpointUrl}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-white hover:bg-white/85 text-black text-sm font-bold cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reintentar</span>
              </button>

              {fetchError.endpointUrl && (
                <>
                  <a
                    href={fetchError.endpointUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#262626] hover:bg-[#333333] border border-white/20 text-white text-sm font-semibold transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Abrir enlace directo</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(fetchError.endpointUrl!)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#262626] hover:bg-[#333333] border border-white/20 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {copiedUrl ? (
                      <Check className="w-4 h-4 text-[#46D369]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedUrl ? 'URL copiada' : 'Copiar URL'}</span>
                  </button>
                </>
              )}

              {onWatchTrailer && (
                <button
                  type="button"
                  onClick={() => {
                    flushSaveProgress();
                    onWatchTrailer();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#E50914] hover:bg-[#B20710] text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  <Film className="w-4 h-4" />
                  <span>Ver Tráiler</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exhausted All Sources Fallback Dialog (blocked unconditionally once started) */}
      {allSourcesExhausted && currentStream && !fetchError && !hasStartedRef.current && !localFileInfo && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-6 bg-black/90">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm pointer-events-none"
            />
          )}
          <div className="relative z-10 w-full max-w-[620px] bg-[#181818]/95 border border-white/15 rounded-[6px] p-6 sm:p-8 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-white">
                  Ninguna fuente pudo reproducirse en el navegador
                </h3>
                <p className="text-sm text-[#CCCCCC] leading-relaxed">
                  Se probaron todas las fuentes disponibles ({streams.length}) con los motores nativo, HLS y MPEG-TS. Algunos enlaces pueden requerir reproductor externo (VLC / MPV) por códec de audio o formato .mkv.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMenu('audio');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-white hover:bg-white/85 text-black text-sm font-bold cursor-pointer transition-colors"
              >
                <SubtitlesAudioIcon />
                <span>Elegir otra fuente</span>
              </button>

              {currentStream.url && (
                <>
                  <a
                    href={currentStream.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#262626] hover:bg-[#333333] border border-white/20 text-white text-sm font-semibold transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Abrir enlace directo</span>
                  </a>
                  <a
                    href={buildVlcUrl(currentStream.url)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#262626] hover:bg-[#333333] border border-white/20 text-white text-sm font-semibold transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Abrir en VLC / MPV</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(currentStream.url!)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#262626] hover:bg-[#333333] border border-white/20 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {copiedUrl ? (
                      <Check className="w-4 h-4 text-[#46D369]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedUrl ? '¡URL copiada!' : 'Copiar URL'}</span>
                  </button>
                </>
              )}

              {onWatchTrailer && (
                <button
                  type="button"
                  onClick={() => {
                    flushSaveProgress();
                    onWatchTrailer();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#E50914] hover:bg-[#B20710] text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  <Film className="w-4 h-4" />
                  <span>Ver Tráiler</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active TV Cast Status Screen ("Transmitiendo a {deviceName}") */}
      <AnimatePresence>
        {castState.isConnected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            onClick={() => togglePlayPause(true)}
            className="absolute inset-0 z-15 bg-black flex items-center px-[7%] pointer-events-auto cursor-pointer overflow-hidden"
          >
            {backdropUrl && (
              <img
                src={backdropUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-35 blur-[10px] scale-105 pointer-events-none"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-black/92 via-black/70 to-black/55 pointer-events-none"
            />
            <div className="relative z-10 max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-[4px] bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] text-xs font-bold uppercase tracking-wider">
                <Tv className="w-4 h-4" />
                <span>
                  Transmitiendo a {castState.deviceName || 'Televisor'}
                </span>
              </div>

              <div className="min-h-[85px] md:min-h-[120px] flex items-end">
                {resolvedLogoUrl && !logoImgError ? (
                  <img
                    src={resolvedLogoUrl}
                    alt={title}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoImgError(true)}
                    className="max-h-[100px] md:max-h-[140px] max-w-[300px] md:max-w-[440px] w-auto object-contain object-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
                  />
                ) : (
                  <h2 className="text-3xl sm:text-5xl font-extrabold text-white leading-tight drop-shadow-lg">
                    {title}
                  </h2>
                )}
              </div>

              {pauseEpisodeHeading && (
                <p className="text-lg sm:text-xl font-bold text-white/95">
                  {pauseEpisodeHeading}
                </p>
              )}

              <p className="text-sm text-[#CCCCCC]">
                {castState.isPaused
                  ? 'En pausa en el televisor · Usa los controles aquí o el control de tu TV.'
                  : 'Reproduciendo en el televisor · Puedes pausar, adelantar, ajustar volumen o cambiar fuente desde aquí.'}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenu('audio');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-white focus:outline-none transition-colors"
                >
                  <SubtitlesAudioIcon />
                  <span>Cambiar fuente / audio</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const pos = castService.disconnect();
                    showToastMessage(
                      `Reproducción retomada aquí (${formatHhMmSs(pos)})`,
                      2800
                    );
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#E50914] hover:bg-[#B20710] text-white text-xs font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-white focus:outline-none transition-colors"
                >
                  <span>Volver a ver aquí</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Netflix Pause Idle Screen ("Estás viendo...") after 3.5s paused */}
      <AnimatePresence>
        {pausedIdle && !isPlaying && hasPlayableStream && !activeMenu && !castState.isConnected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            onClick={() => togglePlayPause(true)}
            className="absolute inset-0 z-10 bg-black/55 flex items-center px-[7%] pointer-events-auto cursor-pointer"
          >
            <div className="max-w-2xl">
              <p className="text-lg md:text-xl font-medium text-[#B3B3B3] mb-3">
                Estás viendo
              </p>
              <div className="min-h-[85px] md:min-h-[120px] flex items-end mb-4">
                {resolvedLogoUrl && !logoImgError ? (
                  <motion.img
                    ref={pauseLogoRef}
                    key={resolvedLogoUrl}
                    src={resolvedLogoUrl}
                    alt={title}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    initial={{ opacity: 0, scale: 0.9, y: 14, filter: 'blur(10px)' }}
                    animate={
                      isPauseLogoLoaded
                        ? { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
                        : { opacity: 0, scale: 0.9, y: 14, filter: 'blur(10px)' }
                    }
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    onLoad={() => setIsPauseLogoLoaded(true)}
                    onError={() => setLogoImgError(true)}
                    className="max-h-[110px] md:max-h-[150px] max-w-[320px] md:max-w-[460px] w-auto object-contain object-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] will-change-[transform,opacity,filter]"
                  />
                ) : (
                  <h2 className="text-3xl sm:text-5xl font-extrabold text-white leading-tight drop-shadow-lg">
                    {title}
                  </h2>
                )}
              </div>
              {pauseEpisodeHeading && (
                <p className="text-lg sm:text-xl font-bold text-white/95 mb-2">
                  {pauseEpisodeHeading}
                </p>
              )}
              {(currentEpisodeOverview || target.item.overview) && (
                <p className="text-sm sm:text-base text-[#D2D2D2] leading-relaxed line-clamp-3 max-w-xl">
                  {currentEpisodeOverview || target.item.overview}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Center Play / Pause Animated Burst */}
      <AnimatePresence>
        {centerBurst && (
          <motion.div
            key={centerBurst.id}
            initial={{ opacity: 0.95, scale: 0.7 }}
            animate={{ opacity: 0, scale: 1.35 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
          >
            <div className="w-20 h-20 rounded-full bg-black/65 border border-white/20 flex items-center justify-center text-white shadow-2xl">
              {centerBurst.kind === 'play' ? (
                <Play className="w-9 h-9 fill-white text-white ml-1" />
              ) : (
                <Pause className="w-9 h-9 fill-white text-white" />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Left / Right -10s / +10s Seek Flash */}
      <AnimatePresence>
        {seekBurst && (
          <motion.div
            key={seekBurst.id}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1.05 }}
            exit={{ opacity: 0, scale: 1.15 }}
            transition={{ duration: 0.35 }}
            className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-30 px-5 py-3 rounded-full bg-black/65 border border-white/15 text-base font-bold text-white shadow-xl ${
              seekBurst.dir === 'back' ? 'left-[14%]' : 'right-[14%]'
            }`}
          >
            {seekBurst.dir === 'back' ? '-10 s' : '+10 s'}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Discrete Auto-Resume Toast */}
      <AnimatePresence>
        {resumeToast && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.22 }}
            className="absolute bottom-[120px] left-6 sm:left-10 z-30 bg-[#181818]/95 border border-white/20 px-4 py-2 rounded-[4px] text-[13px] font-medium text-white shadow-xl pointer-events-none flex items-center gap-2"
          >
            <span className="w-2 h-2 rounded-full bg-[#E50914]" />
            <span>{resumeToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle Skip Feedback Flash */}
      <AnimatePresence>
        {skipFeedback && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute bottom-[120px] right-8 z-30 bg-black/80 border border-white/30 px-4 py-2 rounded-[4px] text-xs font-semibold text-white/90 pointer-events-none"
          >
            {skipFeedback}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preserved Official Netflix 1:1 Skip Intro / Recap / Movie Credits Button */}
      <AnimatePresence>
        {activeSkipPrompt && (
          <motion.button
            key={activeSkipPrompt.kind}
            type="button"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => {
              e.stopPropagation();
              handleTriggerSkip();
            }}
            className="absolute bottom-[120px] right-8 z-40 inline-flex items-center gap-2 bg-black/72 border-[1.5px] border-white/75 hover:bg-white hover:text-black text-white font-semibold text-[15px] px-5 py-2.5 rounded-[2px] shadow-[0_8px_24px_rgba(0,0,0,0.85)] cursor-pointer transition-colors"
          >
            <span>{activeSkipPrompt.label}</span>
            <FastForward className="w-4 h-4" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Preserved Netflix "Siguiente episodio" End-of-Credits Card */}
      <AnimatePresence>
        {showNextCard && nextEpisodeInfo && (
          <motion.div
            key={`next-${nextEpisodeInfo.season}-${nextEpisodeInfo.episode}`}
            initial={{ opacity: 0, x: 24, y: 8 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-[120px] right-8 z-40 w-[min(90vw,360px)] bg-[#181818]/95 backdrop-blur-md border border-white/20 rounded-[6px] shadow-[0_18px_48px_rgba(0,0,0,0.92)] overflow-hidden"
          >
            <div className="flex gap-3 p-3.5 items-center">
              <div className="relative w-[112px] aspect-video rounded-[4px] overflow-hidden bg-[#2A2A2A] shrink-0">
                {nextEpStillUrl && (
                  <img
                    src={nextEpStillUrl}
                    alt={nextEpisodeInfo.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[11px] uppercase tracking-wider font-bold text-[#B3B3B3]">
                  Siguiente episodio
                </p>
                <p className="text-[13px] font-bold text-white line-clamp-2 leading-snug">
                  T{nextEpisodeInfo.season}:E{nextEpisodeInfo.episode} ·{' '}
                  {nextEpisodeInfo.name}
                </p>
              </div>
            </div>

            <div className="px-3.5 pb-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handlePlayNextEpisode}
                className="relative flex-1 overflow-hidden inline-flex items-center justify-center gap-2 bg-white hover:bg-white/90 text-black font-bold text-[13px] px-4 py-2 rounded-[4px] cursor-pointer transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 bottom-0 bg-black/15 transition-all duration-1000 ease-linear"
                  style={{ width: `${(nextCountdown / 5) * 100}%` }}
                />
                <Play className="relative z-10 w-3.5 h-3.5 fill-black text-black" />
                <span className="relative z-10">
                  Reproducir ahora ({nextCountdown}s)
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreditsDismissed(true);
                  setEndedNextActive(false);
                }}
                className="px-3 py-2 rounded-[4px] bg-[#2B2B2B] hover:bg-[#3A3A3A] border border-white/20 text-white text-[13px] font-semibold cursor-pointer transition-colors shrink-0"
              >
                Ver créditos
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Gradient Bar (100% hidden when hideHud is true) */}
      <header
        onMouseEnter={() => setIsHoveringHud(true)}
        onMouseLeave={() => setIsHoveringHud(false)}
        className={`absolute top-0 inset-x-0 z-[35] flex items-center justify-between px-6 py-5 bg-gradient-to-b from-black/80 via-black/35 to-transparent transition-opacity duration-300 ${
          hideHud ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-4">
          <ControlTooltip label="Volver a explorar" position="bottom">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCloseWithSave();
              }}
              aria-label="Volver a explorar"
              className="p-2 -ml-2 text-white hover:scale-110 transition-transform cursor-pointer focus:outline-none"
            >
              <ArrowLeft className="w-8 h-8 sm:w-9 sm:h-9" />
            </button>
          </ControlTooltip>

          {target.shuffleMode && (
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] bg-black/60 border border-white/15 text-[11px] font-semibold text-[#E5E5E5]">
                <Shuffle className="w-3.5 h-3.5 text-[#E50914]" />
                <span>Elegido para ti</span>
              </span>
              {onShuffleNext && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    flushSaveProgress();
                    onShuffleNext();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-white/15 hover:bg-white/25 border border-white/25 text-[12px] font-bold text-white cursor-pointer transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Reproducir otro</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Discreet Top-Right Local File Badge, Cast, Buffer Download & Flag/Local Menu */}
        <div className="relative flex items-center gap-2.5">
          {localFileInfo && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-black/50 border border-white/15 text-[11px] font-semibold text-[#D4D4D4] max-w-[200px] truncate">
              <FolderOpen className="w-3.5 h-3.5 text-[#E50914] shrink-0" />
              <span className="truncate">{localFileInfo.name}</span>
            </span>
          )}
          {resolvedImdbId && <span className="sr-only">{resolvedImdbId}</span>}

          {castState.isConnected && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] font-bold text-[#38BDF8] max-w-[190px] truncate">
              <Tv className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {castState.deviceName || 'TV conectada'}
              </span>
            </span>
          )}

          {/* Universal Cast Button (Google Cast / AirPlay / Remote Playback) */}
          <div className="relative">
            <ControlTooltip
              label={
                castState.isConnected
                  ? `Transmitiendo a ${castState.deviceName || 'TV'}`
                  : 'Transmitir a pantalla'
              }
              position="bottom"
              disabled={activeMenu !== null}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCastButtonClick();
                }}
                aria-label="Transmitir a pantalla"
                aria-expanded={activeMenu === 'cast'}
                className={`p-2 rounded-[4px] hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  castState.isConnected
                    ? 'text-[#38BDF8] bg-[#38BDF8]/15 ring-1 ring-[#38BDF8]/40'
                    : activeMenu === 'cast'
                      ? 'text-[#E50914] bg-white/10'
                      : 'text-[#D4D4D4] hover:text-white'
                }`}
              >
                <Cast className="w-5 h-5" />
              </button>
            </ControlTooltip>

            <AnimatePresence>
              {activeMenu === 'cast' && (
                <NetflixCastPopover
                  isConnected={castState.isConnected}
                  deviceName={castState.deviceName}
                  noticeMessage={castNoticeMessage}
                  remoteStreamUrl={remoteStreamUrl}
                  currentServerLabel={
                    currentStream
                      ? `${currentStream.server} (${currentStream.resolution})`
                      : null
                  }
                  onRetryCast={() => {
                    setActiveMenu(null);
                    void handleCastButtonClick();
                  }}
                  onOpenSources={() => setActiveMenu('audio')}
                  onDisconnectCast={() => {
                    const pos = castService.disconnect();
                    setActiveMenu(null);
                    showToastMessage(
                      `Transmisión detenida (${formatHhMmSs(pos)})`,
                      2600
                    );
                  }}
                  onCopyDirectUrl={() => {
                    if (remoteStreamUrl) void handleCopyUrl(remoteStreamUrl);
                  }}
                  copiedDirectUrl={copiedUrl}
                />
              )}
            </AnimatePresence>
          </div>

          {currentStream?.url && !localFileInfo && (
            <ControlTooltip
              label={
                blobUrl
                  ? 'Guardado en caché (100%) — Descargar'
                  : isCachingBlob && blobCachePercent > 0
                    ? `Almacenando en caché (${blobCachePercent}%) — Descargar`
                    : 'Descargar video'
              }
              position="bottom"
              disabled={activeMenu !== null}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadSource();
                }}
                aria-label="Descargar fuente"
                className="relative p-2 rounded-[4px] text-[#D4D4D4] hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white inline-flex items-center gap-1"
              >
                <Download className="w-5 h-5" />
                {blobUrl ? (
                  <Check className="w-3.5 h-3.5 text-[#46D369]" />
                ) : (
                  isCachingBlob &&
                  blobCachePercent > 0 && (
                    <span className="text-[10px] font-bold tabular-nums text-[#E5E5E5]">
                      {blobCachePercent}%
                    </span>
                  )
                )}
              </button>
            </ControlTooltip>
          )}

          <div className="relative">
            <ControlTooltip
              label="Reportar problema o abrir archivo local"
              position="bottom"
              disabled={activeMenu !== null}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMenu((m) => (m === 'report' ? null : 'report'));
                }}
                aria-label="Opciones y archivo local"
                aria-expanded={activeMenu === 'report'}
                className={`p-2 rounded-[4px] hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  activeMenu === 'report'
                    ? 'text-white bg-white/10'
                    : 'text-[#D4D4D4] hover:text-white'
                }`}
              >
                <Flag className="w-5 h-5" />
              </button>
            </ControlTooltip>

            <AnimatePresence>
              {activeMenu === 'report' && (
                <NetflixReportLocalPopover
                  onReportProblem={() => {
                    setActiveMenu(null);
                    showToastMessage(
                      'Reporte enviado. Gracias por ayudarnos a mejorar la reproducción.',
                      3200
                    );
                  }}
                  onTriggerLocalFile={() => {
                    setActiveMenu(null);
                    localFileInputRef.current?.click();
                  }}
                />
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Bottom Netflix Control Bar & Red Progress Scrubber (100% hidden when hideHud is true) */}
      <footer
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setIsHoveringHud(true)}
        onMouseLeave={() => setIsHoveringHud(false)}
        className={`absolute bottom-0 inset-x-0 z-[35] px-6 pt-12 pb-5 bg-gradient-to-t from-black/85 via-black/55 to-transparent transition-opacity duration-300 ${
          hideHud ||
          (!hasStartedRef.current && (fetchError || allSourcesExhausted) && !activeMenu)
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100'
        }`}
      >
        <div className="relative">
          {/* Active Popover Menu anchored cleanly above Row 1 (progress bar) */}
          <AnimatePresence>
            {activeMenu === 'episodes' && onTargetChange && (
              <NetflixEpisodesPopover
                item={target.item}
                details={seriesDetails}
                currentSeason={target.season ?? 1}
                currentEpisode={target.episode ?? 1}
                savedProgress={savedProgress}
                onSelectEpisode={(nextTarget) => {
                  flushSaveProgress();
                  setActiveMenu(null);
                  onTargetChange(nextTarget);
                }}
              />
            )}

            {activeMenu === 'audio' && (
              <NetflixAudioSubtitlesPopover
                streams={streams}
                activeStreamId={currentStream?.id ?? null}
                onlyFreeFilter={onlyFreeFilter}
                onToggleFreeFilter={() => setOnlyFreeFilter((prev) => !prev)}
                onSelectStream={handleSelectManualSource}
                subtitleChoice={subtitleChoice}
                onSelectSubtitle={(choice) => {
                  setExternalSubActive(false);
                  setSubtitleChoice(choice);
                }}
                hasTextTracks={hasTextTracks}
                externalSubActive={externalSubActive}
                externalSubLabel={externalSubLabel}
                onDisableAllSubtitles={() => {
                  setExternalSubActive(false);
                  setSubtitleChoice('off');
                }}
                onActivateExternalSub={() => {
                  if (subtitleCues.length > 0) {
                    setSubtitleChoice('off');
                    setExternalSubActive(true);
                  }
                }}
                subtitleSize={subtitleSize}
                onChangeSubtitleSize={setSubtitleSize}
                wyzieApiKey={wyzieApiKey}
                onChangeWyzieApiKey={handleChangeWyzieApiKey}
                wyzieTracks={wyzieTracks}
                wyzieSearching={wyzieSearching}
                wyzieError={wyzieError}
                wyzieLoadingTrackId={wyzieLoadingTrackId}
                activeWyzieTrackId={activeWyzieTrackId}
                onSearchWyzie={handleSearchWyzie}
                onSelectWyzieTrack={handleSelectWyzieTrack}
                onUploadSubtitleFile={handleUploadSubtitleFile}
                addons={addons}
                failedAddons={failedAddons}
                onAddAddon={handleAddAddon}
                onRemoveAddon={handleRemoveAddon}
              />
            )}

            {activeMenu === 'speed' && (
              <NetflixSpeedPopover
                playbackRate={playbackRate}
                onSelectSpeed={(speed) => {
                  setPlaybackRate(speed);
                  setActiveMenu(null);
                }}
              />
            )}
          </AnimatePresence>

          {/* Row 1: Red Progress Bar + 160x90 Hover Preview Tooltip + Remaining Time */}
          <div className="flex items-center mb-3.5">
            <div
              ref={seekBarRef}
              role="slider"
              aria-label="Barra de progreso de reproducción"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(displayedTime)}
              data-dragging={isDraggingSeek ? 'true' : 'false'}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                setIsDraggingSeek(true);
                const ratio = computeSeekRatioFromClientX(e.clientX);
                const t = ratio * (duration || 0);
                scrubTimeRef.current = t;
                setScrubTime(t);
                setHoverSeek({ ratio, time: t });
              }}
              onPointerMove={(e) => {
                const ratio = computeSeekRatioFromClientX(e.clientX);
                setHoverSeek({ ratio, time: ratio * (duration || 0) });
              }}
              onPointerLeave={() => {
                if (!isDraggingSeek) setHoverSeek(null);
              }}
              className="relative flex-1 py-2.5 cursor-pointer group/seek flex items-center touch-none"
            >
              {/* Hover Preview Card above cursor (160x90px 16:9) */}
              {hoverSeek && duration > 0 && (
                <div
                  className="pointer-events-none absolute bottom-full mb-3 -translate-x-1/2 flex flex-col items-center z-40"
                  style={{
                    left: `${Math.min(94, Math.max(6, hoverSeek.ratio * 100))}%`,
                  }}
                >
                  <div className="w-[160px] bg-[#141414] border border-white/25 rounded-[2px] overflow-hidden shadow-2xl">
                    {previewThumbUrl && (
                      <img
                        src={previewThumbUrl}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-[160px] h-[90px] object-cover"
                      />
                    )}
                    <div className="py-1 text-center text-[12px] font-bold text-white tabular-nums bg-[#141414]">
                      {formatHhMmSs(hoverSeek.time)}
                    </div>
                  </div>
                </div>
              )}

              {/* Track (4px resting -> 7px hover) */}
              <div
                className={`relative w-full transition-all duration-150 bg-[#5B5B5B]/60 rounded-full overflow-visible ${
                  isDraggingSeek
                    ? 'h-[7px]'
                    : 'h-[4px] group-hover/seek:h-[7px]'
                }`}
              >
                {/* Buffered / Blob Cached segment */}
                <div
                  className="absolute inset-y-0 left-0 bg-[#A3A3A3]/55 rounded-full transition-[width] duration-200"
                  style={{ width: `${effectiveBufferedRatio * 100}%` }}
                />
                {/* Active #E50914 progress */}
                <div
                  className="absolute inset-y-0 left-0 bg-[#E50914] rounded-full"
                  style={{ width: `${progressRatio * 100}%` }}
                />
                {/* Red circular thumb (14px -> 18px hover) */}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[#E50914] shadow-[0_0_8px_rgba(229,9,20,0.7)] transition-all duration-150 ${
                    isDraggingSeek
                      ? 'w-[18px] h-[18px]'
                      : 'w-[14px] h-[14px] group-hover/seek:w-[18px] group-hover/seek:h-[18px]'
                  }`}
                  style={{ left: `${progressRatio * 100}%` }}
                />
              </div>
            </div>

            <span className="ml-4 text-[13px] font-semibold text-white/90 tabular-nums shrink-0 min-w-[74px] text-right">
              {formatRemainingHhMmSs(displayedTime, duration)}
            </span>
          </div>

          {/* Row 2: Netflix Bottom Controls (Title immediately next to Volume) */}
          <div className="relative flex items-center justify-between gap-4">
            {/* Left Controls + Bottom-Left Title */}
            <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
              <ControlTooltip
                label={isPlaying ? 'Pausar (Espacio)' : 'Reproducir (Espacio)'}
                disabled={activeMenu !== null}
              >
                <button
                  type="button"
                  onClick={() => togglePlayPause(false)}
                  aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                  className="p-1.5 text-white hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 sm:w-8 sm:h-8 fill-white text-white" />
                  ) : (
                    <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-white text-white" />
                  )}
                </button>
              </ControlTooltip>

              <ControlTooltip label="Retroceder 10 s (←)" disabled={activeMenu !== null}>
                <button
                  type="button"
                  onClick={() => seekBySeconds(-10)}
                  aria-label="Retroceder 10 segundos"
                  className="p-1.5 text-white hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] shrink-0"
                >
                  <Rewind10Icon rotated={rewindRotating} />
                </button>
              </ControlTooltip>

              <ControlTooltip label="Adelantar 10 s (→)" disabled={activeMenu !== null}>
                <button
                  type="button"
                  onClick={() => seekBySeconds(10)}
                  aria-label="Adelantar 10 segundos"
                  className="p-1.5 text-white hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] shrink-0"
                >
                  <Forward10Icon rotated={forwardRotating} />
                </button>
              </ControlTooltip>

              {/* Volume + Vertical Dark Slider inside invisible pb-3 hover bridge */}
              <div
                onMouseEnter={() => setVolumeHover(true)}
                onMouseLeave={() => {
                  if (!isDraggingVolume) setVolumeHover(false);
                }}
                className="relative flex items-center shrink-0"
              >
                <ControlTooltip
                  label={
                    isMuted || volume === 0
                      ? 'Activar sonido (M)'
                      : 'Silenciar (M)'
                  }
                  disabled={activeMenu !== null || volumeHover || isDraggingVolume}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (castState.isConnected) {
                        castService.toggleMute();
                      } else if (isMuted || volume === 0) {
                        setIsMuted(false);
                        if (volume === 0) setVolume(0.8);
                      } else {
                        setIsMuted(true);
                      }
                      resetActivityTimers();
                    }}
                    aria-label="Volumen"
                    className="p-1.5 text-white hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px]"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-7 h-7 sm:w-8 sm:h-8" />
                    ) : volume < 0.5 ? (
                      <Volume1 className="w-7 h-7 sm:w-8 sm:h-8" />
                    ) : (
                      <Volume2 className="w-7 h-7 sm:w-8 sm:h-8" />
                    )}
                  </button>
                </ControlTooltip>

                <AnimatePresence>
                  {(volumeHover || isDraggingVolume) && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.15 }}
                      className="absolute bottom-full left-1/2 -translate-x-1/2 pb-3 z-50"
                    >
                      <div className="bg-[#262626] rounded-[4px] px-3 py-4 shadow-2xl border border-white/10 flex flex-col items-center justify-center">
                        <div
                          ref={volumeTrackRef}
                          role="slider"
                          aria-label="Control de volumen"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round((isMuted ? 0 : volume) * 100)}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            setIsDraggingVolume(true);
                            updateVolumeFromClientY(e.clientY);
                          }}
                          className="relative w-1.5 h-28 bg-[#5B5B5B] rounded-full cursor-pointer flex items-end touch-none"
                        >
                          <div
                            className="w-full bg-[#E50914] rounded-full relative"
                            style={{
                              height: `${(isMuted ? 0 : volume) * 100}%`,
                            }}
                          >
                            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow" />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Exact Netflix Title & Episode inline right next to Volume */}
              <div className="hidden md:flex items-baseline min-w-0 ml-2 truncate">
                <span className="text-[15px] md:text-[17px] font-bold text-white shrink-0">
                  {title}
                </span>
                {episodeHeading && (
                  <span className="text-[14px] md:text-[15px] text-[#B3B3B3] font-normal ml-2 truncate">
                    {episodeHeading}
                  </span>
                )}
              </div>
            </div>

            {/* Right Controls: Siguiente episodio, Episodios, Audio y Subtítulos, Velocidad, Pantalla Completa */}
            <div className="relative flex items-center gap-3 sm:gap-5 shrink-0">
              {/* 1. Siguiente episodio (series) */}
              {target.mediaType === 'series' && nextEpisodeInfo && onTargetChange && (
                <div
                  onMouseEnter={() => setNextHoverPreview(true)}
                  onMouseLeave={() => setNextHoverPreview(false)}
                  className="relative"
                >
                  <button
                    type="button"
                    onClick={handlePlayNextEpisode}
                    aria-label="Siguiente episodio"
                    className="p-1.5 text-white hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px]"
                  >
                    <NextEpisodeIcon />
                  </button>

                  <AnimatePresence>
                    {nextHoverPreview && !activeMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.15 }}
                        className="pointer-events-none absolute bottom-full right-0 mb-3 w-[280px] bg-[#181818]/95 border border-white/15 rounded-[6px] overflow-hidden shadow-2xl z-50"
                      >
                        <div className="px-3 py-2 border-b border-white/10 text-[12px] font-bold text-white">
                          Siguiente episodio
                        </div>
                        <div className="p-2.5 flex items-center gap-2.5">
                          {nextEpStillUrl && (
                            <img
                              src={nextEpStillUrl}
                              alt={nextEpisodeInfo.name}
                              referrerPolicy="no-referrer"
                              className="w-20 aspect-video rounded-[3px] object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#B3B3B3] font-semibold">
                              T{nextEpisodeInfo.season}:E{nextEpisodeInfo.episode}
                            </p>
                            <p className="text-[12px] font-bold text-white line-clamp-2">
                              {nextEpisodeInfo.name}
                            </p>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* 2. Episodios (series) */}
              {target.mediaType === 'series' && onTargetChange && (
                <ControlTooltip label="Episodios" disabled={activeMenu !== null}>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveMenu((m) => (m === 'episodes' ? null : 'episodes'))
                    }
                    aria-label="Episodios"
                    aria-expanded={activeMenu === 'episodes'}
                    className={`p-1.5 hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] ${
                      activeMenu === 'episodes' ? 'text-[#E50914]' : 'text-white'
                    }`}
                  >
                    <EpisodesListIcon />
                  </button>
                </ControlTooltip>
              )}

              {/* 3. Audio y Subtítulos (entre Episodios y Velocidad) */}
              <ControlTooltip
                label="Audio y subtítulos"
                disabled={activeMenu !== null}
              >
                <button
                  type="button"
                  onClick={() =>
                    setActiveMenu((m) => (m === 'audio' ? null : 'audio'))
                  }
                  aria-label="Audio y subtítulos"
                  aria-expanded={activeMenu === 'audio'}
                  className={`p-1.5 hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] ${
                    activeMenu === 'audio' ? 'text-[#E50914]' : 'text-white'
                  }`}
                >
                  <SubtitlesAudioIcon />
                </button>
              </ControlTooltip>

              {/* 4. Velocidad de reproducción (solo icono velocímetro) */}
              <ControlTooltip
                label={`Velocidad (${playbackRate}x)`}
                disabled={activeMenu !== null}
              >
                <button
                  type="button"
                  onClick={() =>
                    setActiveMenu((m) => (m === 'speed' ? null : 'speed'))
                  }
                  aria-label="Velocidad de reproducción"
                  aria-expanded={activeMenu === 'speed'}
                  className={`p-1.5 hover:scale-125 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px] ${
                    activeMenu === 'speed' ? 'text-[#E50914]' : 'text-white'
                  }`}
                >
                  <SpeedometerIcon />
                </button>
              </ControlTooltip>

              {/* 5. Pantalla Completa (4 esquinas con separación en hover) */}
              <ControlTooltip
                label={
                  isFullscreen
                    ? 'Salir de pantalla completa (F)'
                    : 'Pantalla completa (F)'
                }
                disabled={activeMenu !== null}
              >
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Pantalla completa"
                  className="p-1.5 group/fs text-white hover:scale-110 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[4px]"
                >
                  <FullscreenIcon isFullscreen={isFullscreen} />
                </button>
              </ControlTooltip>
            </div>
          </div>
        </div>
      </footer>
    </motion.div>
  );
}
