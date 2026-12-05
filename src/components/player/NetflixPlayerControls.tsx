import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cast,
  Check,
  Copy,
  Flag,
  FolderOpen,
  KeyRound,
  Loader2,
  Play,
  Power,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tv,
  Upload,
} from 'lucide-react';
import type {
  EpisodeItem,
  MediaDetails,
  MediaItem,
  PlaybackTarget,
  SeasonSummary,
} from '../../types/tmdb';
import {
  fetchTvSeasonDetails,
  getCachedTvSeasonDetails,
  getImageUrl,
} from '../../services/tmdb';
import type { ParsedStream, StreamAddon } from '../../services/streamApi';
import { checkAddonsHealth } from '../../services/streamApi';
import type { WyzieSubtitleTrack } from '../../services/subtitlesApi';
import {
  PLAYBACK_SPEEDS,
  type SubtitleChoice,
} from '../../utils/playerEngineHelpers';
import type { SubtitleSize } from '../../utils/subtitleParser';
import {
  getEpisodeKey,
  type WatchProgressItem,
} from '../../utils/watchProgressHelpers';

/* ─── Authentic Netflix SVG Icons (viewBox 0 0 24 24) ───────────────────── */

export function Rewind10Icon({ rotated }: { rotated: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      animate={{ rotate: rotated ? -45 : 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      className="w-7 h-7 sm:w-8 sm:h-8"
      aria-hidden="true"
    >
      <path
        d="M12 5.2A7.3 7.3 0 1 1 5.1 10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M12 2.4L8.6 5.3L12 8.1Z"
        fill="currentColor"
      />
      <text
        x="12"
        y="15.3"
        textAnchor="middle"
        fill="currentColor"
        fontSize="7.4"
        fontWeight="700"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        10
      </text>
    </motion.svg>
  );
}

export function Forward10Icon({ rotated }: { rotated: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      animate={{ rotate: rotated ? 45 : 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      className="w-7 h-7 sm:w-8 sm:h-8"
      aria-hidden="true"
    >
      <path
        d="M12 5.2A7.3 7.3 0 1 0 18.9 10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M12 2.4L15.4 5.3L12 8.1Z"
        fill="currentColor"
      />
      <text
        x="12"
        y="15.3"
        textAnchor="middle"
        fill="currentColor"
        fontSize="7.4"
        fontWeight="700"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        10
      </text>
    </motion.svg>
  );
}

export function NextEpisodeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="w-6 h-6 sm:w-7 sm:h-7"
      aria-hidden="true"
    >
      <path d="M5 4.8v14.4c0 .7.8 1.1 1.4.7l10.2-7.2c.5-.4.5-1.1 0-1.5L6.4 4.1C5.8 3.7 5 4.1 5 4.8z" />
      <rect x="18" y="4.5" width="2.2" height="15" rx="0.8" />
    </svg>
  );
}

export function EpisodesListIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6 sm:w-7 sm:h-7"
      aria-hidden="true"
    >
      <rect x="3" y="8" width="13.5" height="11.5" rx="1.5" />
      <path d="M6.5 5.2h12.8a1.2 1.2 0 0 1 1.2 1.2v10.2" />
      <path d="M9.5 2.6h10.8a1.2 1.2 0 0 1 1.2 1.2v9.5" />
    </svg>
  );
}

export function SubtitlesAudioIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6 sm:w-7 sm:h-7"
      aria-hidden="true"
    >
      <path d="M4.2 4.8h15.6a1.8 1.8 0 0 1 1.8 1.8v9.4a1.8 1.8 0 0 1-1.8 1.8H9.2l-4.2 3v-3H4.2a1.8 1.8 0 0 1-1.8-1.8V6.6a1.8 1.8 0 0 1 1.8-1.8z" />
      <path d="M6.5 9.8h4.2" />
      <path d="M13 9.8h4.5" />
      <path d="M6.5 13.4h6.8" />
      <path d="M15.4 13.4h2.1" />
    </svg>
  );
}

export function SpeedometerIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6 sm:w-7 sm:h-7"
      aria-hidden="true"
    >
      <path d="M3.6 16.8A9.5 9.5 0 1 1 20.4 16.8" />
      <path d="M12 14.5l4.3-4.3" />
      <circle cx="12" cy="14.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function FullscreenIcon({ isFullscreen }: { isFullscreen: boolean }) {
  if (isFullscreen) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-6 h-6 sm:w-7 sm:h-7 transition-transform duration-200 group-hover/fs:scale-95"
        aria-hidden="true"
      >
        <path d="M8.5 3.5v3.2a1.8 1.8 0 0 1-1.8 1.8H3.5" />
        <path d="M20.5 8.5h-3.2a1.8 1.8 0 0 1-1.8-1.8V3.5" />
        <path d="M3.5 15.5h3.2a1.8 1.8 0 0 1 1.8 1.8v3.2" />
        <path d="M15.5 20.5v-3.2a1.8 1.8 0 0 1 1.8-1.8h3.2" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6 sm:w-7 sm:h-7 transition-transform duration-200 group-hover/fs:scale-[1.15]"
      aria-hidden="true"
    >
      <path d="M3.5 8.2V4.8A1.3 1.3 0 0 1 4.8 3.5h3.4" />
      <path d="M15.8 3.5h3.4a1.3 1.3 0 0 1 1.3 1.3v3.4" />
      <path d="M20.5 15.8v3.4a1.3 1.3 0 0 1-1.3 1.3h-3.4" />
      <path d="M8.2 20.5H4.8a1.3 1.3 0 0 1-1.3-1.3v-3.4" />
    </svg>
  );
}

/* ─── Tooltip Wrapper ──────────────────────────────────────────────────── */

export function ControlTooltip({
  label,
  position = 'top',
  disabled = false,
  children,
}: {
  label: string;
  position?: 'top' | 'bottom';
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="relative group/tip flex items-center justify-center">
      {children}
      {!disabled && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-[4px] bg-[#181818]/95 border border-white/15 text-[11px] font-semibold text-white shadow-lg opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 z-50 ${
            position === 'top' ? 'bottom-full mb-3' : 'top-full mt-2.5'
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

/* ─── 2-Column Audio & Subtítulos Popover (Left Checkmark Style) ───────── */

interface AudioSubtitlesPopoverProps {
  streams: ParsedStream[];
  activeStreamId: string | null;
  onlyFreeFilter: boolean;
  onToggleFreeFilter: () => void;
  onSelectStream: (stream: ParsedStream) => void;
  subtitleChoice: SubtitleChoice;
  onSelectSubtitle: (choice: SubtitleChoice) => void;
  hasTextTracks: boolean;
  externalSubActive: boolean;
  externalSubLabel: string | null;
  onDisableAllSubtitles: () => void;
  onActivateExternalSub: () => void;
  subtitleSize: SubtitleSize;
  onChangeSubtitleSize: (size: SubtitleSize) => void;
  wyzieApiKey: string;
  onChangeWyzieApiKey: (key: string) => void;
  wyzieTracks: WyzieSubtitleTrack[];
  wyzieSearching: boolean;
  wyzieError: string | null;
  wyzieLoadingTrackId: string | null;
  activeWyzieTrackId: string | null;
  onSearchWyzie: (keyOverride?: string) => void;
  onSelectWyzieTrack: (track: WyzieSubtitleTrack) => void;
  onUploadSubtitleFile: (file: File) => void;
  addons: StreamAddon[];
  failedAddons?: string[];
  onAddAddon: (url: string) => void;
  onRemoveAddon: (id: string) => void;
}

export function NetflixAudioSubtitlesPopover({
  streams,
  activeStreamId,
  onlyFreeFilter,
  onToggleFreeFilter,
  onSelectStream,
  subtitleChoice,
  onSelectSubtitle,
  hasTextTracks,
  externalSubActive,
  externalSubLabel,
  onDisableAllSubtitles,
  onActivateExternalSub,
  subtitleSize,
  onChangeSubtitleSize,
  wyzieApiKey,
  onChangeWyzieApiKey,
  wyzieTracks,
  wyzieSearching,
  wyzieError,
  wyzieLoadingTrackId,
  activeWyzieTrackId,
  onSearchWyzie,
  onSelectWyzieTrack,
  onUploadSubtitleFile,
  addons,
  failedAddons,
  onAddAddon,
  onRemoveAddon,
}: AudioSubtitlesPopoverProps) {
  const subtitleFileInputRef = useRef<HTMLInputElement>(null);
  const [addonUrl, setAddonUrl] = useState('');
  const [addonHealth, setAddonHealth] = useState<
    Record<string, { ok: boolean; detail: string }>
  >({});
  const [checkingAddons, setCheckingAddons] = useState(false);

  const handleCheckAddons = async () => {
    if (checkingAddons) return;
    setCheckingAddons(true);
    try {
      const results = await checkAddonsHealth(addons);
      const next: Record<string, { ok: boolean; detail: string }> = {};
      for (const item of results) {
        next[item.addon.id] = { ok: item.ok, detail: item.detail };
      }
      setAddonHealth(next);
    } finally {
      setCheckingAddons(false);
    }
  };

  const visibleStreams = onlyFreeFilter
    ? streams.filter((s) => s.isFree)
    : streams;

  const embeddedSubtitleOptions: Array<{ id: SubtitleChoice; label: string }> = [
    { id: 'es', label: 'Español (pista integrada)' },
    { id: 'en', label: 'Inglés (pista integrada)' },
  ];

  const isOffSelected = !externalSubActive && subtitleChoice === 'off';

  const sizeOptions: Array<{ id: SubtitleSize; label: string }> = [
    { id: 'sm', label: 'Pequeño' },
    { id: 'md', label: 'Mediano' },
    { id: 'lg', label: 'Grande' },
  ];

  return (
    <motion.div
      role="dialog"
      aria-label="Audio y subtítulos"
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-full right-0 mb-3 w-[min(94vw,620px)] bg-[#262626]/95 backdrop-blur-md border border-white/10 rounded-[4px] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.95)] z-50"
    >
      <input
        ref={subtitleFileInputRef}
        type="file"
        accept=".srt,.vtt,text/vtt,application/x-subrip"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onUploadSubtitleFile(file);
        }}
        className="hidden"
      />

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
        {/* Left Column: Audio & Sources */}
        <div className="sm:col-span-6 flex flex-col max-h-[360px]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[18px] font-bold text-white leading-tight">
              Audio
            </h3>
            <button
              type="button"
              onClick={onToggleFreeFilter}
              className={`text-[10px] font-bold px-2 py-0.5 rounded-[3px] border cursor-pointer transition-colors ${
                onlyFreeFilter
                  ? 'bg-[#46D369]/20 border-[#46D369] text-[#46D369]'
                  : 'bg-white/5 border-white/20 text-[#B3B3B3] hover:text-white'
              }`}
            >
              Solo FREE
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 space-y-1">
            {visibleStreams.length === 0 ? (
              <p className="text-xs text-[#999999] py-4">
                No hay fuentes disponibles con el filtro actual.
              </p>
            ) : (
              visibleStreams.map((stream) => {
                const isActive = stream.id === activeStreamId;
                return (
                  <button
                    key={stream.id}
                    type="button"
                    onClick={() => onSelectStream(stream)}
                    className={`w-full text-left px-2 py-2 rounded-[4px] transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isActive
                        ? 'text-white bg-white/10 font-semibold'
                        : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span className="w-4 h-4 mt-0.5 shrink-0 flex items-center justify-center">
                      {isActive && <Check className="w-4 h-4 text-white stroke-[2.5]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[13px] leading-snug">
                        <span className="px-1.5 py-[1px] text-[10px] font-bold tracking-wider rounded-[2px] border border-white/30 bg-white/10 text-white shrink-0">
                          {stream.languageFlag}
                        </span>
                        <span className="truncate">{stream.languageLabel}</span>
                        <span className="px-1 py-[1px] text-[10px] font-bold bg-white/15 rounded-[2px] text-white">
                          {stream.resolution}
                        </span>
                        {stream.freeLabel && (
                          <span className="px-1 py-[1px] text-[9px] font-extrabold bg-[#46D369]/20 text-[#46D369] rounded-[2px]">
                            {stream.freeLabel}
                          </span>
                        )}
                        {stream.isTrial && (
                          <span className="px-1 py-[1px] text-[9px] font-bold bg-amber-500/20 text-amber-300 rounded-[2px]">
                            TRIAL
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#8C8C8C] truncate">
                        {stream.server}
                        {stream.addonLabel ? ` · ${stream.addonLabel}` : ''}
                        {stream.playerHint ? ` · ${stream.playerHint}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-white/10 shrink-0">
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C8C8C]">
                Addons Stremio ({addons.length})
              </span>
              <div className="flex items-center gap-2">
                {failedAddons && failedAddons.length > 0 && (
                  <span className="text-[10px] text-[#8C8C8C]">
                    {failedAddons.length} sin respuesta
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleCheckAddons}
                  disabled={checkingAddons}
                  className="text-[10px] font-semibold px-1.5 py-[1px] rounded-[2px] bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer disabled:opacity-50 disabled:cursor-default"
                >
                  {checkingAddons ? 'Probando…' : 'Probar'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1 mb-1.5 max-h-[92px] overflow-y-auto">
              {addons.map((addon) => {
                const health = addonHealth[addon.id];
                const failed = Boolean(failedAddons?.includes(addon.label));
                const dead = health ? !health.ok : failed;
                const title = health
                  ? `${addon.label}: ${health.detail}`
                  : failed
                    ? `${addon.label} no respondió`
                    : addon.baseUrl;
                return (
                  <span
                    key={addon.id}
                    title={title}
                    className={
                      dead
                        ? 'inline-flex items-center gap-1 px-1.5 py-[1px] text-[10px] rounded-[2px] bg-white/5 border border-white/10 text-[#6E6E6E] line-through'
                        : 'inline-flex items-center gap-1 px-1.5 py-[1px] text-[10px] rounded-[2px] bg-white/10 border border-white/15 text-white'
                    }
                  >
                    <span
                      aria-hidden="true"
                      className={
                        dead
                          ? 'w-1.5 h-1.5 rounded-full bg-[#E50914]'
                          : health
                            ? 'w-1.5 h-1.5 rounded-full bg-[#46D369]'
                            : 'w-1.5 h-1.5 rounded-full bg-[#6E6E6E]'
                      }
                    />
                    {addon.label}
                    {!addon.builtin && (
                      <button
                        type="button"
                        aria-label={`Quitar addon ${addon.label}`}
                        onClick={() => onRemoveAddon(addon.id)}
                        className="text-[#8C8C8C] hover:text-white cursor-pointer leading-none"
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const url = addonUrl.trim();
                if (!url) return;
                onAddAddon(url);
                setAddonUrl('');
              }}
              className="flex gap-1"
            >
              <input
                value={addonUrl}
                onChange={(e) => setAddonUrl(e.target.value)}
                placeholder="https://addon/manifest.json"
                aria-label="URL del manifest del addon"
                className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-[3px] px-2 py-1 text-[11px] text-white placeholder:text-[#6E6E6E] focus:outline-none focus:border-white/40"
              />
              <button
                type="submit"
                className="px-2 py-1 rounded-[3px] bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white cursor-pointer"
              >
                Añadir
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Subtítulos (Desactivados, Pistas, Wyzie Subs & Archivo local) */}
        <div className="sm:col-span-6 flex flex-col max-h-[360px] sm:border-l sm:border-white/10 sm:pl-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[18px] font-bold text-white leading-tight">
              Subtítulos
            </h3>
            <button
              type="button"
              onClick={() => subtitleFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-semibold text-white cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Cargar .SRT / .VTT</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 space-y-3">
            {/* Core toggle list */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={onDisableAllSubtitles}
                className={`w-full text-left px-2 py-1.5 rounded-[4px] text-[13px] transition-colors cursor-pointer flex items-center gap-2 ${
                  isOffSelected
                    ? 'text-white bg-white/10 font-semibold'
                    : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="w-4 h-4 shrink-0 flex items-center justify-center">
                  {isOffSelected && <Check className="w-4 h-4 text-white stroke-[2.5]" />}
                </span>
                <span>Desactivados</span>
              </button>

              {externalSubLabel && (
                <button
                  type="button"
                  onClick={onActivateExternalSub}
                  className={`w-full text-left px-2 py-1.5 rounded-[4px] text-[13px] transition-colors cursor-pointer flex items-center gap-2 ${
                    externalSubActive
                      ? 'text-white bg-white/10 font-semibold'
                      : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span className="w-4 h-4 shrink-0 flex items-center justify-center">
                    {externalSubActive && (
                      <Check className="w-4 h-4 text-[#E50914] stroke-[2.5]" />
                    )}
                  </span>
                  <span className="truncate flex-1">{externalSubLabel}</span>
                  <span className="px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider border border-white/25 rounded-[2px] text-white/90 shrink-0">
                    EXT
                  </span>
                </button>
              )}

              {hasTextTracks &&
                embeddedSubtitleOptions.map((opt) => {
                  const isSelected =
                    !externalSubActive && subtitleChoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectSubtitle(opt.id)}
                      className={`w-full text-left px-2 py-1.5 rounded-[4px] text-[13px] transition-colors cursor-pointer flex items-center gap-2 ${
                        isSelected
                          ? 'text-white bg-white/10 font-semibold'
                          : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <span className="w-4 h-4 shrink-0 flex items-center justify-center">
                        {isSelected && (
                          <Check className="w-4 h-4 text-white stroke-[2.5]" />
                        )}
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
            </div>

            {/* Subtitle Size Selector */}
            <div className="pt-2 border-t border-white/10">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#999999] mb-1.5">
                Tamaño de texto
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {sizeOptions.map((sz) => {
                  const active = subtitleSize === sz.id;
                  return (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => onChangeSubtitleSize(sz.id)}
                      className={`py-1 rounded-[3px] text-[11px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-white text-black border-white'
                          : 'bg-white/5 text-[#CCCCCC] border-white/15 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {sz.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Wyzie Subs Online Search */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#999999]">
                  Buscar en Wyzie Subs
                </p>
                <span className="text-[10px] text-[#808080]">sub.wyzie.io</span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#808080] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={wyzieApiKey}
                    onChange={(e) => onChangeWyzieApiKey(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onSearchWyzie(wyzieApiKey);
                      }
                    }}
                    placeholder="API Key de Wyzie Subs..."
                    aria-label="API Key de Wyzie Subs"
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-[3px] bg-black/50 border border-white/20 focus:border-white text-[12px] text-white placeholder-[#777777] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={wyzieSearching}
                  onClick={() => onSearchWyzie(wyzieApiKey)}
                  aria-label="Buscar subtítulos en Wyzie"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] bg-[#E50914] hover:bg-[#B20710] disabled:opacity-60 text-white text-[12px] font-bold cursor-pointer transition-colors shrink-0"
                >
                  {wyzieSearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Buscar</span>
                </button>
              </div>

              {wyzieError && (
                <p className="text-[11px] text-[#E50914] leading-snug">
                  {wyzieError}
                </p>
              )}

              {wyzieTracks.length > 0 && (
                <div className="space-y-1 max-h-[120px] overflow-y-auto pr-0.5">
                  {wyzieTracks.map((track) => {
                    const isSelectedTrack =
                      externalSubActive && activeWyzieTrackId === track.id;
                    const isLoadingThis = wyzieLoadingTrackId === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        disabled={isLoadingThis}
                        onClick={() => onSelectWyzieTrack(track)}
                        className={`w-full text-left px-2 py-1.5 rounded-[3px] text-[12px] flex items-center gap-2 cursor-pointer transition-colors ${
                          isSelectedTrack
                            ? 'bg-white/15 text-white font-semibold'
                            : 'text-[#CCCCCC] hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="px-1 py-[1px] text-[9px] font-bold uppercase border border-white/25 rounded-[2px] shrink-0">
                          {track.language || 'SUB'}
                        </span>
                        <span className="truncate flex-1">{track.display}</span>
                        {isLoadingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : isSelectedTrack ? (
                          <Check className="w-3.5 h-3.5 text-[#46D369] shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/* ─── Episodes Accordion Popover (Series) ──────────────────────────────── */

interface EpisodesPopoverProps {
  item: MediaItem;
  details: MediaDetails | null;
  currentSeason: number;
  currentEpisode: number;
  savedProgress?: WatchProgressItem | null;
  onSelectEpisode: (nextTarget: PlaybackTarget) => void;
}

export function NetflixEpisodesPopover({
  item,
  details,
  currentSeason,
  currentEpisode,
  savedProgress,
  onSelectEpisode,
}: EpisodesPopoverProps) {
  const [selectedSeason, setSelectedSeason] = useState(currentSeason);
  const [expandedEpisode, setExpandedEpisode] = useState<number>(currentEpisode);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(
    () => getCachedTvSeasonDetails(item.id, currentSeason)?.episodes ?? []
  );
  const [loading, setLoading] = useState(
    !getCachedTvSeasonDetails(item.id, currentSeason)
  );

  const seasonsList: SeasonSummary[] = (details?.seasons ?? []).filter(
    (s) => s.season_number > 0
  );

  useEffect(() => {
    setExpandedEpisode(selectedSeason === currentSeason ? currentEpisode : 1);
  }, [currentEpisode, currentSeason, selectedSeason]);

  useEffect(() => {
    const cached = getCachedTvSeasonDetails(item.id, selectedSeason);
    if (cached) {
      setEpisodes(cached.episodes ?? []);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchTvSeasonDetails(item.id, selectedSeason)
      .then((res) => {
        if (!cancelled) {
          setEpisodes(res.episodes ?? []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEpisodes([]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, selectedSeason]);

  const fallbackBackdrop = getImageUrl(
    item.backdrop_path || item.poster_path,
    'w300'
  );

  return (
    <motion.div
      role="dialog"
      aria-label="Selector de episodios"
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-full right-0 mb-3 w-[min(92vw,420px)] max-h-[450px] bg-[#181818]/98 backdrop-blur-md border border-white/10 rounded-[4px] shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden z-50"
    >
      <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
        <h3 className="text-[16px] font-bold text-white">Episodios</h3>
        {seasonsList.length > 0 && (
          <select
            aria-label="Temporada"
            value={selectedSeason}
            onChange={(e) => setSelectedSeason(Number(e.target.value))}
            className="bg-[#262626] border border-white/20 text-white text-xs font-semibold px-2.5 py-1.5 rounded-[4px] focus:outline-none cursor-pointer"
          >
            {seasonsList.map((s) => (
              <option key={s.season_number} value={s.season_number}>
                {s.name || `Temporada ${s.season_number}`}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-white/10">
        {loading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 rounded-[4px] bg-white/10 animate-pulse"
              />
            ))}
          </div>
        ) : episodes.length === 0 ? (
          <p className="p-4 text-xs text-[#999999]">
            No hay episodios disponibles para esta temporada.
          </p>
        ) : (
          episodes.map((ep) => {
            const isCurrent =
              selectedSeason === currentSeason &&
              ep.episode_number === currentEpisode;
            const isExpanded = expandedEpisode === ep.episode_number;
            const stillUrl = getImageUrl(ep.still_path, 'w300') || fallbackBackdrop;
            const epProg =
              savedProgress?.episodeProgress?.[
                getEpisodeKey(selectedSeason, ep.episode_number)
              ];

            return (
              <div
                key={ep.id}
                onMouseEnter={() => setExpandedEpisode(ep.episode_number)}
                className={`transition-colors ${
                  isCurrent || isExpanded ? 'bg-white/[0.07]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isExpanded) {
                      onSelectEpisode({
                        item,
                        mediaType: 'series',
                        season: selectedSeason,
                        episode: ep.episode_number,
                        subtitle: `T${selectedSeason}:E${ep.episode_number} - ${ep.name}`,
                      });
                    } else {
                      setExpandedEpisode(ep.episode_number);
                    }
                  }}
                  className="w-full text-left px-4 py-3 flex items-center gap-3 cursor-pointer"
                >
                  <span
                    className={`w-5 text-center text-sm font-bold tabular-nums shrink-0 ${
                      isCurrent ? 'text-white' : 'text-[#B3B3B3]'
                    }`}
                  >
                    {ep.episode_number}
                  </span>
                  <span className="text-[14px] font-semibold text-white truncate flex-1">
                    {ep.name}
                  </span>
                  {isCurrent && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-[2px] bg-[#E50914] text-white shrink-0">
                      Actual
                    </span>
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                      className="overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectEpisode({
                            item,
                            mediaType: 'series',
                            season: selectedSeason,
                            episode: ep.episode_number,
                            subtitle: `T${selectedSeason}:E${ep.episode_number} - ${ep.name}`,
                          })
                        }
                        className="w-full text-left px-4 pb-3.5 pt-0.5 flex items-start gap-3 cursor-pointer group/ep"
                      >
                        <div className="relative w-[118px] aspect-video rounded-[3px] overflow-hidden bg-[#2A2A2A] shrink-0">
                          {stillUrl && (
                            <img
                              src={stillUrl}
                              alt={ep.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover/ep:scale-105 transition-transform duration-200"
                            />
                          )}
                          <div className="absolute inset-0 bg-black/35 group-hover/ep:bg-black/50 flex items-center justify-center transition-colors">
                            <span className="w-8 h-8 rounded-full border border-white/80 bg-black/50 flex items-center justify-center">
                              <Play className="w-3.5 h-3.5 fill-white text-white ml-0.5" />
                            </span>
                          </div>
                          {epProg && epProg.progressPercent > 0 && (
                            <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/30">
                              <div
                                className="h-full bg-[#E50914]"
                                style={{
                                  width: `${Math.min(100, Math.max(0, epProg.progressPercent))}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                        <p className="text-[12px] text-[#B3B3B3] line-clamp-3 leading-relaxed flex-1">
                          {ep.overview || 'Sin descripción disponible.'}
                        </p>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </div>
    </motion.div>
  );
}

/* ─── Classic Horizontal 5-Node Speed Bar Popover ──────────────────────── */

export function NetflixSpeedPopover({
  playbackRate,
  onSelectSpeed,
}: {
  playbackRate: number;
  onSelectSpeed: (speed: number) => void;
}) {
  return (
    <motion.div
      role="dialog"
      aria-label="Velocidad de reproducción"
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-full right-0 mb-3 w-[min(90vw,360px)] bg-[#262626]/95 backdrop-blur-md border border-white/10 rounded-[4px] px-6 py-5 shadow-[0_20px_60px_rgba(0,0,0,0.95)] z-50"
    >
      <h3 className="text-[16px] font-bold text-white mb-5">
        Velocidad de reproducción
      </h3>

      <div className="relative pt-2 pb-1">
        {/* Connecting horizontal line across the 5 circular nodes */}
        <div
          aria-hidden="true"
          className="absolute left-[10%] right-[10%] top-[16px] h-[2px] bg-white/25"
        />

        <div className="relative flex items-start justify-between">
          {PLAYBACK_SPEEDS.map((speed) => {
            const isSelected = Math.abs(playbackRate - speed) < 0.01;
            const label = speed === 1 ? '1x (Normal)' : `${speed}x`;
            return (
              <button
                key={speed}
                type="button"
                onClick={() => onSelectSpeed(speed)}
                className="flex flex-col items-center gap-2.5 cursor-pointer group/node min-w-[54px]"
              >
                <span
                  className={`w-4 h-4 rounded-full transition-all ${
                    isSelected
                      ? 'bg-white scale-125 ring-4 ring-white/25 shadow-[0_0_10px_rgba(255,255,255,0.65)]'
                      : 'bg-[#7A7A7A] border-2 border-[#262626] group-hover/node:bg-white group-hover/node:scale-110'
                  }`}
                />
                <span
                  className={`text-[11px] font-semibold text-center whitespace-nowrap ${
                    isSelected
                      ? 'text-white'
                      : 'text-[#9A9A9A] group-hover/node:text-white'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}

/* ─── Top-Right Report / Local File Popover ────────────────────────────── */

export function NetflixReportLocalPopover({
  onReportProblem,
  onTriggerLocalFile,
}: {
  onReportProblem: () => void;
  onTriggerLocalFile: () => void;
}) {
  return (
    <motion.div
      role="menu"
      aria-label="Opciones de reproducción"
      initial={{ opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="absolute top-full right-0 mt-2 w-[240px] bg-[#262626]/95 backdrop-blur-md border border-white/15 rounded-[4px] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.95)] z-50"
    >
      <button
        type="button"
        role="menuitem"
        onClick={onReportProblem}
        className="w-full text-left px-3 py-2.5 rounded-[3px] text-[13px] font-medium text-[#E5E5E5] hover:text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer transition-colors"
      >
        <Flag className="w-4 h-4 text-[#B3B3B3]" />
        <span>Reportar un problema</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onTriggerLocalFile}
        className="w-full text-left px-3 py-2.5 rounded-[3px] text-[13px] font-medium text-[#E5E5E5] hover:text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer transition-colors"
      >
        <FolderOpen className="w-4 h-4 text-[#B3B3B3]" />
        <span>Reproducir archivo local</span>
      </button>
    </motion.div>
  );
}

/* ─── Top-Right Cast Status / Requirements Popover ──────────────────────── */

export function NetflixCastPopover({
  isConnected,
  deviceName,
  noticeMessage,
  remoteStreamUrl,
  currentServerLabel,
  onRetryCast,
  onOpenSources,
  onDisconnectCast,
  onCopyDirectUrl,
  copiedDirectUrl,
}: {
  isConnected: boolean;
  deviceName: string | null;
  noticeMessage: string | null;
  remoteStreamUrl: string | null;
  currentServerLabel?: string | null;
  onRetryCast: () => void;
  onOpenSources: () => void;
  onDisconnectCast: () => void;
  onCopyDirectUrl: () => void;
  copiedDirectUrl: boolean;
}) {
  return (
    <motion.div
      role="dialog"
      aria-label="Transmitir a pantalla"
      initial={{ opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="absolute top-full right-0 mt-2 w-[min(90vw,330px)] bg-[#1C1C1C]/96 backdrop-blur-md border border-white/15 rounded-[6px] p-4 shadow-[0_20px_54px_rgba(0,0,0,0.95)] z-50 space-y-3"
    >
      {isConnected ? (
        <>
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[4px] bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center shrink-0">
              <Tv className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider font-bold text-[#38BDF8]">
                Conectado a TV
              </p>
              <p className="text-[14px] font-bold text-white truncate">
                {deviceName || 'Televisor'}
              </p>
              {currentServerLabel && (
                <p className="text-[11px] text-[#999999] truncate mt-0.5">
                  Fuente activa: {currentServerLabel}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <button
              type="button"
              onClick={onOpenSources}
              className="w-full text-left px-3 py-2 rounded-[4px] bg-white/8 hover:bg-white/15 border border-white/10 text-[12px] font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#CCCCCC]" />
              <span>Cambiar fuente o audio en la TV</span>
            </button>

            <button
              type="button"
              onClick={onDisconnectCast}
              className="w-full text-left px-3 py-2 rounded-[4px] bg-[#E50914]/15 hover:bg-[#E50914]/25 border border-[#E50914]/40 text-[12px] font-bold text-[#FF6B73] flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              <span>Detener transmisión y seguir aquí</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[4px] bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Cast className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[13px] font-bold text-white">
                Transmitir a televisor
              </p>
              <p className="text-[12px] text-[#B3B3B3] leading-relaxed">
                {noticeMessage ||
                  'Para transmitir a tu TV abre CINEFLUX en Chrome o Edge bajo http://localhost o https:// en el mismo Wi-Fi de tu televisor (o Safari para AirPlay).'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onRetryCast}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-white hover:bg-white/90 text-black text-[12px] font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reintentar</span>
            </button>

            {remoteStreamUrl && (
              <button
                type="button"
                onClick={onCopyDirectUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#2B2B2B] hover:bg-[#3A3A3A] border border-white/15 text-white text-[12px] font-semibold cursor-pointer transition-colors"
              >
                {copiedDirectUrl ? (
                  <Check className="w-3.5 h-3.5 text-[#46D369]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedDirectUrl ? 'Copiado' : 'Copiar URL'}</span>
              </button>
            )}
          </div>
        </>
      )}
    </motion.div>
  );
}
