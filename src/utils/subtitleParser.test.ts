import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findActiveSubtitleCues,
  parseSrtOrVtt,
  parseTimestampToSeconds,
  selectBestTmdbLogo,
  stripSubtitleTags,
} from './subtitleParser.ts';

test('parseTimestampToSeconds handles SRT commas, VTT dots, and MM:SS formats', () => {
  assert.equal(parseTimestampToSeconds('00:01:23,450'), 83.45);
  assert.equal(parseTimestampToSeconds('01:00:00.500'), 3600.5);
  assert.equal(parseTimestampToSeconds('02:15.250'), 135.25);
});

test('stripSubtitleTags removes HTML and ASS styling tags cleanly', () => {
  assert.equal(
    stripSubtitleTags('{\\an8}<i>Hola</i> &amp; <b>Adiós</b><br/>Mundo'),
    'Hola & Adiós\nMundo'
  );
});

test('parseSrtOrVtt parses SRT and WebVTT cues accurately and skips headers', () => {
  const srt = `1
00:00:01,000 --> 00:00:03,500
<i>Primera línea</i>
Segunda línea

2
00:00:05,200 --> 00:00:08,000
Texto final &quot;prueba&quot;`;

  const srtCues = parseSrtOrVtt(srt);
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].start, 1);
  assert.equal(srtCues[0].end, 3.5);
  assert.equal(srtCues[0].text, 'Primera línea\nSegunda línea');
  assert.equal(srtCues[1].text, 'Texto final "prueba"');

  const vtt = `WEBVTT

NOTE comment block

00:10.000 --> 00:13.500 align:start position:10%
Bienvenido a Cineflux`;

  const vttCues = parseSrtOrVtt(vtt);
  assert.equal(vttCues.length, 1);
  assert.equal(vttCues[0].start, 10);
  assert.equal(vttCues[0].end, 13.5);
  assert.equal(vttCues[0].text, 'Bienvenido a Cineflux');

  assert.deepEqual(
    findActiveSubtitleCues(srtCues, 2.0).map((c) => c.text),
    ['Primera línea\nSegunda línea']
  );
  assert.equal(findActiveSubtitleCues(srtCues, 4.0).length, 0);
});

test('selectBestTmdbLogo prefers Spanish then English then first available', () => {
  assert.equal(
    selectBestTmdbLogo([
      { file_path: '/en.png', iso_639_1: 'en' },
      { file_path: '/es.png', iso_639_1: 'es' },
    ])?.file_path,
    '/es.png'
  );
  assert.equal(
    selectBestTmdbLogo([
      { file_path: '/fr.png', iso_639_1: 'fr' },
      { file_path: '/en.png', iso_639_1: 'en' },
    ])?.file_path,
    '/en.png'
  );
  assert.equal(selectBestTmdbLogo([]), null);
});
