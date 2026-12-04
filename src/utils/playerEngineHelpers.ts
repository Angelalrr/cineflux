import type { ParsedStream } from '../services/streamApi';

export type PlaybackEngine = 'native' | 'hls' | 'mpegts';

export const ENGINE_SEQUENCE: readonly PlaybackEngine[] = [
  'native',
  'hls',
  'mpegts',
];

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

export type SubtitleChoice = 'off' | 'es' | 'en';

export interface PlaybackAttemptState {
  streamId: string;
  engine: PlaybackEngine;
}

export function getNextPlaybackAttempt(
  currentEngine: PlaybackEngine,
  currentStreamId: string,
  streams: ParsedStream[],
  exhaustedStreamIds: Set<string>
): PlaybackAttemptState | null {
  const engineIdx = ENGINE_SEQUENCE.indexOf(currentEngine);
  if (engineIdx >= 0 && engineIdx < ENGINE_SEQUENCE.length - 1) {
    return {
      streamId: currentStreamId,
      engine: ENGINE_SEQUENCE[engineIdx + 1],
    };
  }

  // All 3 engines failed for currentStreamId: move silently to next non-exhausted stream
  const updatedExhausted = new Set(exhaustedStreamIds);
  updatedExhausted.add(currentStreamId);

  const currentIdx = streams.findIndex((s) => s.id === currentStreamId);
  const searchOrder =
    currentIdx >= 0
      ? [...streams.slice(currentIdx + 1), ...streams.slice(0, currentIdx)]
      : streams;

  const nextStream = searchOrder.find(
    (s) => Boolean(s.url) && !updatedExhausted.has(s.id)
  );
  if (!nextStream) return null;

  return {
    streamId: nextStream.id,
    engine: 'native',
  };
}

export function formatHhMmSs(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatRemainingHhMmSs(
  currentTime: number,
  duration: number
): string {
  if (!Number.isFinite(duration) || duration <= 0) return '-00:00:00';
  const remaining = Math.max(0, duration - Math.max(0, currentTime));
  return `-${formatHhMmSs(remaining)}`;
}

export function clampSeekTime(target: number, duration: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  if (!Number.isFinite(duration) || duration <= 0) return target;
  return Math.min(duration, Math.max(0, target));
}

export function buildVlcUrl(streamUrl: string): string {
  return `vlc://${streamUrl}`;
}

export type SeekRecoveryStage = 'none' | 'retry-target' | 'restore-from';

export interface PlaybackFailureDecision {
  action: 'retry-target' | 'restore-from' | 'retry-current' | 'advance-stream';
  nextStage: SeekRecoveryStage;
  resumeTime: number | null;
}

export function decidePlaybackFailureAction(params: {
  wasStreamPlayable: boolean;
  recentSeek: boolean;
  seekStage: SeekRecoveryStage;
  fromTime: number;
  toTime: number;
  midPlayRecovered: boolean;
}): PlaybackFailureDecision {
  const {
    wasStreamPlayable,
    recentSeek,
    seekStage,
    fromTime,
    toTime,
    midPlayRecovered,
  } = params;

  if (!wasStreamPlayable) {
    return {
      action: 'advance-stream',
      nextStage: 'none',
      resumeTime: null,
    };
  }

  if (recentSeek) {
    if (seekStage === 'none') {
      return {
        action: 'retry-target',
        nextStage: 'retry-target',
        resumeTime: toTime,
      };
    }
    if (seekStage === 'retry-target') {
      return {
        action: 'restore-from',
        nextStage: 'restore-from',
        resumeTime: fromTime,
      };
    }
  } else if (!midPlayRecovered) {
    return {
      action: 'retry-current',
      nextStage: 'none',
      resumeTime: fromTime,
    };
  }

  return {
    action: 'advance-stream',
    nextStage: 'none',
    resumeTime: fromTime > 1 ? fromTime : null,
  };
}

export function getSafeSeekTarget(params: {
  requestedTime: number;
  duration: number;
  seekableMaxEnd: number | null;
  bufferedEnd: number;
}): { targetTime: number; limitedByServer: boolean } {
  const clamped = clampSeekTime(params.requestedTime, params.duration);
  if (
    params.seekableMaxEnd !== null &&
    params.seekableMaxEnd <= 1 &&
    clamped > Math.max(2, params.bufferedEnd)
  ) {
    return {
      targetTime: Math.max(
        0,
        params.bufferedEnd > 1 ? params.bufferedEnd - 0.5 : 0
      ),
      limitedByServer: true,
    };
  }
  return {
    targetTime: clamped,
    limitedByServer: false,
  };
}

export function clampCommitSeekTime(target: number, duration: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  if (!Number.isFinite(duration) || duration <= 0) return target;
  const maxSafe = duration > 1.5 ? duration - 1.5 : duration;
  return Math.min(maxSafe, Math.max(0, target));
}

export interface SeekHealDecisionInput {
  /** El elemento <video> quedo en estado de error. */
  videoError: boolean;
  /** Posicion a la que se pidio saltar. */
  targetTime: number;
  /** Posicion actual del elemento. */
  currentTime: number;
  /** Posicion al momento de pedir el salto. */
  anchorTime: number;
  /** Fin del buffer disponible. */
  bufferedEnd: number;
  /** El elemento sigue resolviendo el salto. */
  seeking: boolean;
  /** readyState del elemento (0..4). */
  readyState: number;
}

/**
 * Decide si un salto necesita curacion (reintento en sitio o cambio de fuente).
 * Un salto lento no es un salto roto: si el elemento ya tiene datos para
 * reproducir, el buffer cubre el destino, o la posicion avanzo, no se toca
 * la fuente. Una posicion clavada sin datos, o un seeking eterno, si estan rotos.
 */
export function shouldHealSeek(params: SeekHealDecisionInput): boolean {
  if (params.videoError) return true;
  if (params.readyState >= 2 && !params.seeking) return false;

  const atTarget = Math.abs(params.currentTime - params.targetTime) <= 2.5;
  const advanced = params.currentTime > params.anchorTime + 0.5;
  const bufferCoversTarget =
    Number.isFinite(params.bufferedEnd) &&
    params.bufferedEnd >= params.targetTime - 0.5;

  // Clavado en el destino pero sin datos: seeking eterno.
  if (atTarget) return params.seeking || params.readyState < 2;
  if (advanced) return false;
  if (bufferCoversTarget && !params.seeking) return false;
  return true;
}

export function canBackgroundCacheStream(
  url?: string,
  isHls?: boolean
): boolean {
  if (!url || isHls) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(blob|data):/i.test(trimmed)) return false;
  if (/\.m3u8(\?|$)/i.test(trimmed)) return false;
  return /^https?:\/\//i.test(trimmed);
}

export function getUntestedDirectStream(
  streams: ParsedStream[],
  triedStreamIds: Set<string>
): ParsedStream | null {
  return (
    streams.find((s) => Boolean(s.url) && !triedStreamIds.has(s.id)) ?? null
  );
}

