import assert from 'node:assert/strict';
import { BOT_PROFILES, cloneBalanceConfig } from '../src/config/balance.ts';
import { ChartAnalyzer } from '../src/core/chart_analyzer.ts';
import { MatchEngine } from '../src/core/match_engine.ts';
import { parseOsuFile } from '../src/core/osu_parser.ts';
import { OszImportError, parseOszPackage } from '../src/core/osz_importer.ts';
import { runReplay } from '../src/core/replay.ts';
import { createZipArchive, readZipArchive } from '../src/core/zip_reader.ts';
import { registerImportedPack, unregisterImportedPack } from '../src/songs/index.ts';

function makeDummyWav(durationSec = 2, sampleRate = 8000): Uint8Array {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = new Uint8Array(44 + dataSize);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();
  buf.set(enc.encode('RIFF'), 0);
  view.setUint32(4, 36 + dataSize, true);
  buf.set(enc.encode('WAVE'), 8);
  buf.set(enc.encode('fmt '), 12);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  buf.set(enc.encode('data'), 36);
  view.setUint32(40, dataSize, true);
  return buf;
}

function buildSample4kOsu(versionName: string, totalMs = 24000): string {
  const lines: string[] = [
    'osu file format v14',
    '',
    '[General]',
    'AudioFilename: audio.wav',
    'AudioLeadIn: 0',
    'Mode: 3',
    '',
    '[Metadata]',
    'Title:Starlight Circuit',
    'TitleUnicode:星光迴路',
    'Artist:BattleRhythm Lab',
    'Creator:Tester',
    `Version:${versionName}`,
    'BeatmapID:9001',
    '',
    '[Difficulty]',
    'HPDrainRate:8',
    'CircleSize:4',
    'OverallDifficulty:8',
    '',
    '[Events]',
    '0,0,"bg.png",0,0',
    '',
    '[TimingPoints]',
    '1000,400,4,1,0,80,1,0', // 150 BPM
    '12000,-100,4,1,0,90,0,1', // Kiai start
    '14000,333.333,4,1,0,90,1,1', // 180 BPM + Kiai
    '',
    '[HitObjects]',
  ];

  const xs = [64, 192, 320, 448];
  let idx = 0;
  for (let t = 1800; t <= totalMs - 1500; t += 250) {
    const lane = idx % 4;
    if (idx % 12 === 0 && t + 450 < totalMs - 1500) {
      // Mania Hold note with bitmask 128
      lines.push(`${xs[lane]},192,${t},128,0,${t + 400}:0:0:0:0:`);
    } else if (idx % 8 === 0) {
      // Chord (type 5 = new combo tap)
      lines.push(`${xs[lane]},192,${t},5,4,0:0:0:0:`);
      lines.push(`${xs[(lane + 2) % 4]},192,${t},1,0,0:0:0:0:`);
    } else {
      lines.push(`${xs[lane]},192,${t},1,0,0:0:0:0:`);
    }
    idx++;
  }
  return lines.join('\r\n');
}

Deno.test('zip_reader: Store + Deflate round-trip and case-insensitive lookup', async () => {
  const enc = new TextEncoder();
  const zipBytes = await createZipArchive([
    { name: 'Charts\\MyMap [4K].osu', data: enc.encode('osu file format v14\n'), compress: true },
    { name: 'Audio.wav', data: makeDummyWav(0.2), compress: false },
  ]);

  const archive = readZipArchive(zipBytes);
  assert.equal(archive.entries.length, 2);

  const osu = archive.findEntry('charts/mymap [4k].osu');
  assert.ok(osu);
  assert.equal(await osu!.readText(), 'osu file format v14\n');

  const audio = archive.findEntry('audio.WAV');
  assert.ok(audio);
  assert.equal((await audio!.readBytes()).byteLength, makeDummyWav(0.2).byteLength);
});

Deno.test('osu_parser: maps 4K columns, holds, multi-BPM/Kiai, and rejects non-4K charts', () => {
  const osuText = buildSample4kOsu('4K MX', 12000);
  const parsed = parseOsuFile(osuText, { packId: 'pack1', fileName: 'test.osu' });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.song.title, '星光迴路');
  assert.equal(parsed.song.sourceType, 'osu');
  assert.equal(parsed.audioFileName, 'audio.wav');
  assert.equal(parsed.backgroundFileName, 'bg.png');
  assert.ok(parsed.song.timingSections && parsed.song.timingSections.length >= 2);
  assert.ok(parsed.song.notes.some((n) => n.kind === 'hold' && n.endMs !== null));
  assert.ok(parsed.song.notes.some((n) => n.lane === 0));
  assert.ok(parsed.song.notes.some((n) => n.lane === 3));

  // Verify 7K rejection
  const osu7k = osuText.replace('CircleSize:4', 'CircleSize:7');
  const res7k = parseOsuFile(osu7k, { packId: 'pack1', fileName: '7k.osu' });
  assert.equal(res7k.ok, false);
  if (!res7k.ok) {
    assert.equal(res7k.reason, 'not_4k');
    assert.equal(res7k.keyCount, 7);
  }

  // Verify osu!standard Mode:0 rejection
  const osuStd = osuText.replace('Mode: 3', 'Mode: 0');
  const resStd = parseOsuFile(osuStd, { packId: 'pack1', fileName: 'std.osu' });
  assert.equal(resStd.ok, false);
  if (!resStd.ok) {
    assert.equal(resStd.reason, 'not_mania');
  }
});

Deno.test('osz_importer + MatchEngine: imports multi-BPM .osz, filters 7K, runs Junk battle with 0 violations', async () => {
  const enc = new TextEncoder();
  const valid4kNormal = buildSample4kOsu('4K Normal', 26000);
  const valid4kHard = buildSample4kOsu('4K Hard', 26000);
  const invalid7k = valid4kHard.replace('CircleSize:4', 'CircleSize:7').replace('Version:4K Hard', 'Version:7K Insane');
  const tinyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const oszBytes = await createZipArchive([
    { name: 'Starlight (4K Normal).osu', data: enc.encode(valid4kNormal), compress: true },
    { name: 'Starlight (4K Hard).osu', data: enc.encode(valid4kHard), compress: true },
    { name: 'Starlight (7K Insane).osu', data: enc.encode(invalid7k), compress: true },
    { name: 'audio.wav', data: makeDummyWav(1), compress: false },
    { name: 'bg.png', data: tinyPng, compress: false },
  ]);

  const imported = await parseOszPackage(oszBytes, 'Starlight.osz', 'test_pack');
  assert.equal(imported.songs.length, 2);
  assert.notEqual(imported.songs[0].id, imported.songs[1].id, 'Each difficulty in .osz must have a unique song.id');
  assert.equal(imported.skippedCount, 1);
  assert.ok(imported.audioFiles.has('audio.wav'));
  assert.ok(imported.songs[0].backgroundDataUrl?.startsWith('data:image/png;base64,'));

  const song = imported.songs[0];
  const config = cloneBalanceConfig();
  const grid = ChartAnalyzer.analyze(song, config);
  assert.ok(grid.beatTimesMs.length > 20, 'Multi-BPM grid should generate beat timestamps');

  // Register temporarily for deterministic replay lookup
  registerImportedPack(imported.packId, imported.songs);
  try {
    const engine = new MatchEngine({
      song,
      matchSeed: 7777,
      p1: { label: 'Ace', botProfile: BOT_PROFILES.ace },
      p2: { label: 'Club', botProfile: BOT_PROFILES.club },
      config,
      recordReplay: true,
    });

    const result = engine.runToCompletion(10);
    assert.equal(
      result.telemetry.auditViolations,
      0,
      `Audit violations on imported osu chart: ${result.telemetry.auditDetails.join('; ')}`,
    );
    assert.ok(result.telemetry.players[1].totalJunkSpawned > 0, 'Expected Junk spawned on imported osu chart');

    const replay = engine.exportReplay();
    const replayed = runReplay(replay, 10);
    assert.equal(replayed.winner, result.winner);
    assert.ok(Math.abs(replayed.scores[0].matchScore - result.scores[0].matchScore) < 1e-6);
  } finally {
    unregisterImportedPack(imported.packId);
  }
});

Deno.test('osz_importer: throws structured error when .osz contains zero 4K charts', async () => {
  const enc = new TextEncoder();
  const only7k = buildSample4kOsu('7K Only', 8000).replace('CircleSize:4', 'CircleSize:7');
  const oszBytes = await createZipArchive([
    { name: 'map7k.osu', data: enc.encode(only7k) },
    { name: 'audio.wav', data: makeDummyWav(0.5) },
  ]);

  await assert.rejects(
    () => parseOszPackage(oszBytes, '7konly.osz', 'bad_pack'),
    (err: unknown) => err instanceof OszImportError && err.code === 'no_4k_charts',
  );
});
