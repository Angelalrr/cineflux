import test from 'node:test';
import assert from 'node:assert/strict';
import type { ParsedStream } from '../services/streamApi.ts';
import {
  buildVlcUrl,
  canBackgroundCacheStream,
  clampCommitSeekTime,
  clampSeekTime,
  decidePlaybackFailureAction,
  ENGINE_SEQUENCE,
  formatHhMmSs,
  formatRemainingHhMmSs,
  getNextPlaybackAttempt,
  getSafeSeekTarget,
  getUntestedDirectStream,
} from './playerEngineHelpers.ts';

function makeStream(id: string): ParsedStream {
  return {
    id,
    kind: 'directo',
    name: `🇲🇽 1080p`,
    title: 'Audio Latino [FREE]',
    url: `https://addon.notorrent2.workers.dev/redirect?p=${id}`,
    server: 'Test',
    resolution: '1080p',
    resolutionRank: 3,
    languageGroup: 'latino',
    languageFlag: 'LAT',
    languageLabel: 'Audio Latino',
    isFree: true,
    freeLabel: 'FREE',
    isTrial: false,
    isHls: false,
    notWebReady: false,
  };
}

test('ENGINE_SEQUENCE attempts native -> hls -> mpegts in order', () => {
  assert.deepEqual(ENGINE_SEQUENCE, ['native', 'hls', 'mpegts']);
});

test('getNextPlaybackAttempt steps through native -> hls -> mpegts then skips silently to next stream', () => {
  const streams = [makeStream('s1'), makeStream('s2'), makeStream('s3')];
  const exhausted = new Set<string>();

  const step1 = getNextPlaybackAttempt('native', 's1', streams, exhausted);
  assert.deepEqual(step1, { streamId: 's1', engine: 'hls' });

  const step2 = getNextPlaybackAttempt('hls', 's1', streams, exhausted);
  assert.deepEqual(step2, { streamId: 's1', engine: 'mpegts' });

  // After mpegts fails on s1, advance silently to s2 starting with native
  const step3 = getNextPlaybackAttempt('mpegts', 's1', streams, exhausted);
  assert.deepEqual(step3, { streamId: 's2', engine: 'native' });

  // After all streams exhausted, returns null
  exhausted.add('s1');
  exhausted.add('s2');
  const stepDone = getNextPlaybackAttempt('mpegts', 's3', streams, exhausted);
  assert.equal(stepDone, null);
});

test('formatHhMmSs and formatRemainingHhMmSs format exact Netflix timestamps', () => {
  assert.equal(formatHhMmSs(0), '00:00:00');
  assert.equal(formatHhMmSs(1458), '00:24:18');
  assert.equal(formatHhMmSs(5818), '01:36:58');
  assert.equal(formatRemainingHhMmSs(1458, 5818), '-01:12:40');
});

test('clampSeekTime clamps cleanly and buildVlcUrl prefixes vlc://', () => {
  assert.equal(clampSeekTime(-5, 600), 0);
  assert.equal(clampSeekTime(650, 600), 600);
  assert.equal(clampSeekTime(240, 600), 240);
  assert.equal(
    buildVlcUrl('https://addon.notorrent2.workers.dev/redirect?p=abc'),
    'vlc://https://addon.notorrent2.workers.dev/redirect?p=abc'
  );
});

test('decidePlaybackFailureAction retries target then restores fromTime instead of dropping a working stream on seek error', () => {
  // Initial probe failure before playback started -> advance stream immediately
  assert.deepEqual(
    decidePlaybackFailureAction({
      wasStreamPlayable: false,
      recentSeek: false,
      seekStage: 'none',
      fromTime: 0,
      toTime: 0,
      midPlayRecovered: false,
    }),
    { action: 'advance-stream', nextStage: 'none', resumeTime: null }
  );

  // Seek failed on an already-working stream -> step 1: retry same source at target time
  assert.deepEqual(
    decidePlaybackFailureAction({
      wasStreamPlayable: true,
      recentSeek: true,
      seekStage: 'none',
      fromTime: 42,
      toTime: 300,
      midPlayRecovered: false,
    }),
    { action: 'retry-target', nextStage: 'retry-target', resumeTime: 300 }
  );

  // Retry at target time also failed -> step 2: restore working stream at fromTime
  assert.deepEqual(
    decidePlaybackFailureAction({
      wasStreamPlayable: true,
      recentSeek: true,
      seekStage: 'retry-target',
      fromTime: 42,
      toTime: 300,
      midPlayRecovered: false,
    }),
    { action: 'restore-from', nextStage: 'restore-from', resumeTime: 42 }
  );

  // Even restore failed -> step 3: advance to another stream preserving fromTime
  assert.deepEqual(
    decidePlaybackFailureAction({
      wasStreamPlayable: true,
      recentSeek: true,
      seekStage: 'restore-from',
      fromTime: 42,
      toTime: 300,
      midPlayRecovered: false,
    }),
    { action: 'advance-stream', nextStage: 'none', resumeTime: 42 }
  );
});

test('getSafeSeekTarget clamps non-seekable streams cleanly and allows normal Range streams', () => {
  assert.deepEqual(
    getSafeSeekTarget({
      requestedTime: 300,
      duration: 600,
      seekableMaxEnd: 0,
      bufferedEnd: 18,
    }),
    { targetTime: 17.5, limitedByServer: true }
  );

  assert.deepEqual(
    getSafeSeekTarget({
      requestedTime: 300,
      duration: 600,
      seekableMaxEnd: 600,
      bufferedEnd: 18,
    }),
    { targetTime: 300, limitedByServer: false }
  );
});

test('clampCommitSeekTime leaves 1.5s margin before duration end', () => {
  assert.equal(clampCommitSeekTime(-10, 600), 0);
  assert.equal(clampCommitSeekTime(600, 600), 598.5);
  assert.equal(clampCommitSeekTime(599, 600), 598.5);
  assert.equal(clampCommitSeekTime(320, 600), 320);
  assert.equal(clampCommitSeekTime(2, 1), 1);
});

test('canBackgroundCacheStream filters out blob, data, and m3u8 streams', () => {
  assert.equal(canBackgroundCacheStream('https://cdn.example.com/movie.mp4', false), true);
  assert.equal(canBackgroundCacheStream('https://cdn.example.com/master.m3u8?t=1', false), false);
  assert.equal(canBackgroundCacheStream('https://cdn.example.com/video', true), false);
  assert.equal(canBackgroundCacheStream('blob:http://localhost:3000/123', false), false);
  assert.equal(canBackgroundCacheStream(undefined, false), false);
});

test('getUntestedDirectStream returns first stream not yet tried', () => {
  const streams = [makeStream('s1'), makeStream('s2'), makeStream('s3')];
  const tried = new Set(['s1']);
  assert.equal(getUntestedDirectStream(streams, tried)?.id, 's2');
  tried.add('s2');
  tried.add('s3');
  assert.equal(getUntestedDirectStream(streams, tried), null);
});

