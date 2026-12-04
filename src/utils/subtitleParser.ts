import type { TmdbImageLogo } from '../types/tmdb';

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

export type SubtitleSize = 'sm' | 'md' | 'lg';

export function parseTimestampToSeconds(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s)) {
      return h * 3600 + m * 60 + s;
    }
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (Number.isFinite(m) && Number.isFinite(s)) {
      return m * 60 + s;
    }
  }
  return Number.NaN;
}

export function stripSubtitleTags(raw: string): string {
  return raw
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

export function parseSrtOrVtt(content: string): SubtitleCue[] {
  if (!content || typeof content !== 'string') return [];

  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const rawBlock = blocks[i].trim();
    if (!rawBlock) continue;

    if (
      /^WEBVTT\b/i.test(rawBlock) ||
      /^NOTE\b/i.test(rawBlock) ||
      /^STYLE\b/i.test(rawBlock) ||
      /^REGION\b/i.test(rawBlock)
    ) {
      continue;
    }

    const lines = rawBlock.split('\n');
    let timeLineIdx = -1;
    for (let l = 0; l < lines.length; l += 1) {
      if (lines[l].includes('-->')) {
        timeLineIdx = l;
        break;
      }
    }
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndPart] = timeLine.split('-->');
    if (!rawStart || !rawEndPart) continue;

    // Strip optional VTT cue settings after end timestamp (e.g. "00:01:02.000 align:start")
    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const start = parseTimestampToSeconds(rawStart);
    const end = parseTimestampToSeconds(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      continue;
    }

    const textLines = lines
      .slice(timeLineIdx + 1)
      .map((line) => stripSubtitleTags(line))
      .filter((line) => line.length > 0);

    const text = textLines.join('\n').trim();
    if (!text) continue;

    cues.push({
      id: `cue-${i}-${start}`,
      start,
      end,
      text,
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function findActiveSubtitleCues(
  cues: SubtitleCue[],
  currentTime: number
): SubtitleCue[] {
  if (!cues.length || !Number.isFinite(currentTime) || currentTime < 0) {
    return [];
  }
  const active: SubtitleCue[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (cue.start > currentTime) break;
    if (currentTime >= cue.start && currentTime <= cue.end) {
      active.push(cue);
    }
  }
  return active;
}

export function selectBestTmdbLogo(
  logos?: TmdbImageLogo[] | null
): TmdbImageLogo | null {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const valid = logos.filter((l) => Boolean(l?.file_path));
  if (valid.length === 0) return null;
  return (
    valid.find((l) => l.iso_639_1 === 'es') ||
    valid.find((l) => l.iso_639_1 === 'en') ||
    valid[0]
  );
}
