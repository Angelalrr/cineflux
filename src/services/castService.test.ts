import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ParsedStream } from './streamApi';
import {
  buildCastMediaCustomData,
  detectCastEnvironmentSupport,
  guessCastContentType,
  isRemoteHttpUrl,
  pickBestCastableStream,
} from './castService';

function makeStream(overrides: Partial<ParsedStream> = {}): ParsedStream {
  return {
    id: 'directo-0-VidPlay-1080p',
    kind: 'directo',
    name: 'VidPlay',
    title: 'VidPlay 1080p',
    url: 'https://cdn.example.com/movie.mp4',
    server: 'VidPlay',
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
    ...overrides,
  };
}

describe('castService pure helpers', () => {
  it('accepts only http/https remote URLs and strictly rejects blob/data/file URLs', () => {
    assert.equal(isRemoteHttpUrl('https://cdn.example.com/video.mp4'), true);
    assert.equal(isRemoteHttpUrl('http://localhost:8080/stream.m3u8'), true);
    assert.equal(isRemoteHttpUrl('blob:http://localhost:3000/1234-5678'), false);
    assert.equal(isRemoteHttpUrl('data:video/mp4;base64,AAAA'), false);
    assert.equal(isRemoteHttpUrl('file:///Users/demo/movie.mp4'), false);
    assert.equal(isRemoteHttpUrl(''), false);
    assert.equal(isRemoteHttpUrl(null), false);
  });

  it('guesses accurate MIME types for HLS, MKV, WebM, TS, and MP4 streams', () => {
    assert.equal(
      guessCastContentType('https://cdn.example.com/master.m3u8?token=1'),
      'application/x-mpegURL'
    );
    assert.equal(
      guessCastContentType('https://cdn.example.com/stream', true),
      'application/x-mpegURL'
    );
    assert.equal(
      guessCastContentType('https://cdn.example.com/movie.mkv'),
      'video/x-matroska'
    );
    assert.equal(
      guessCastContentType('https://cdn.example.com/clip.webm'),
      'video/webm'
    );
    assert.equal(
      guessCastContentType('https://cdn.example.com/video.mp4'),
      'video/mp4'
    );
  });

  it('picks preferred remote stream or falls back to web-ready direct stream', () => {
    const mkvStream = makeStream({
      id: 'mkv',
      notWebReady: true,
      url: 'https://cdn.example.com/film.mkv',
    });
    const mp4Stream = makeStream({
      id: 'mp4',
      notWebReady: false,
      url: 'https://cdn.example.com/film.mp4',
    });
    const blobStream = makeStream({
      id: 'blob',
      url: 'blob:http://localhost:3000/abc',
    });

    assert.equal(pickBestCastableStream([mkvStream, mp4Stream])?.id, 'mp4');
    assert.equal(
      pickBestCastableStream([mkvStream, mp4Stream], mkvStream)?.id,
      'mkv'
    );
    assert.equal(
      pickBestCastableStream([mp4Stream], blobStream)?.id,
      'mp4'
    );
  });

  it('builds structured customData for series and movies', () => {
    assert.deepEqual(
      buildCastMediaCustomData({
        tmdbId: 1396,
        mediaType: 'series',
        season: 2,
        episode: 5,
        episodeName: 'Breakage',
        server: 'VidPlay',
      }),
      {
        tmdbId: 1396,
        mediaType: 'series',
        season: 2,
        episode: 5,
        episodeName: 'Breakage',
        server: 'VidPlay',
      }
    );
  });

  it('detects Google Cast, AirPlay, Remote Playback, and unsupported browsers accurately', () => {
    assert.equal(
      detectCastEnvironmentSupport({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36',
        hasCastSdk: true,
        hasAirPlayPicker: false,
        hasRemotePlayback: true,
        isSecureOrLocalhost: true,
      }).primaryLayer,
      'google-cast'
    );

    assert.equal(
      detectCastEnvironmentSupport({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15',
        hasCastSdk: false,
        hasAirPlayPicker: true,
        hasRemotePlayback: false,
        isSecureOrLocalhost: true,
      }).primaryLayer,
      'airplay'
    );

    assert.equal(
      detectCastEnvironmentSupport({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0',
        hasCastSdk: false,
        hasAirPlayPicker: false,
        hasRemotePlayback: false,
        isSecureOrLocalhost: true,
      }).primaryLayer,
      'unsupported'
    );

    assert.equal(
      detectCastEnvironmentSupport({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36',
        hasCastSdk: false,
        hasAirPlayPicker: false,
        hasRemotePlayback: true,
        isSecureOrLocalhost: false,
      }).primaryLayer,
      'unsupported'
    );
  });
});
