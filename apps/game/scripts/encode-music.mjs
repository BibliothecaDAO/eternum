#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MUSIC_RULE = Object.freeze({
  codec: "mp3",
  sampleRate: 44100,
  channels: 2,
  kbps: 160,
  lufs: -16,
  truePeak: -1.5,
});

const LUFS_TOLERANCE = 1;
const AUDIO_EXTENSIONS = new Set([".mp3", ".flac", ".wav", ".ogg", ".m4a"]);
const MPEG1_LAYER3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG1_SAMPLE_RATES = [44100, 48000, 32000];

const id3Length = (bytes) =>
  bytes.length > 10 && bytes.toString("latin1", 0, 3) === "ID3"
    ? 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9])
    : 0;

const mp3Format = (bytes) => {
  for (let at = id3Length(bytes); at + 4 <= bytes.length; at += 1) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) continue;
    const isMpeg1Layer3 = ((bytes[at + 1] >> 3) & 3) === 3 && ((bytes[at + 1] >> 1) & 3) === 1;
    if (!isMpeg1Layer3) return null;
    return {
      codec: "mp3",
      kbps: MPEG1_LAYER3_KBPS[bytes[at + 2] >> 4],
      sampleRate: MPEG1_SAMPLE_RATES[(bytes[at + 2] >> 2) & 3],
      channels: bytes[at + 3] >> 6 === 3 ? 1 : 2,
    };
  }
  return null;
};

const matchesRuleFormat = (format) =>
  format !== null &&
  format.kbps === MUSIC_RULE.kbps &&
  format.sampleRate === MUSIC_RULE.sampleRate &&
  format.channels === MUSIC_RULE.channels;

const measureLoudness = (file) => {
  const { stderr, status } = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-af",
      `loudnorm=I=${MUSIC_RULE.lufs}:TP=${MUSIC_RULE.truePeak}:print_format=json`,
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  if (status !== 0) throw new Error(`ffmpeg could not measure ${file}: ${stderr}`);
  const start = stderr.lastIndexOf("{");
  return JSON.parse(stderr.slice(start, stderr.indexOf("}", start) + 1));
};

const meetsRule = (file) =>
  extname(file) === ".mp3" &&
  matchesRuleFormat(mp3Format(readFileSync(file))) &&
  Math.abs(Number(measureLoudness(file).input_i) - MUSIC_RULE.lufs) <= LUFS_TOLERANCE;

const encode = (source) => {
  const measured = measureLoudness(source);
  const target = source.slice(0, -extname(source).length) + ".mp3";
  const partial = `${target}.partial.mp3`;
  const loudnorm = [
    `loudnorm=I=${MUSIC_RULE.lufs}:TP=${MUSIC_RULE.truePeak}`,
    `measured_I=${measured.input_i}:measured_TP=${measured.input_tp}`,
    `measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}`,
    `offset=${measured.target_offset}:linear=true`,
  ].join(":");
  execFileSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      source,
      "-map",
      "0:a:0",
      "-map_metadata",
      "-1",
      "-af",
      loudnorm,
      "-ar",
      String(MUSIC_RULE.sampleRate),
      "-ac",
      String(MUSIC_RULE.channels),
      "-c:a",
      "libmp3lame",
      "-b:a",
      `${MUSIC_RULE.kbps}k`,
      partial,
    ],
    { stdio: "inherit" },
  );
  renameSync(partial, target);
  if (target !== source) rmSync(source);
  return target;
};

const musicFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return musicFiles(path);
    return AUDIO_EXTENSIONS.has(extname(entry.name)) && !entry.name.endsWith(".partial.mp3") ? [path] : [];
  });

const run = (files) => {
  for (const file of files) {
    if (meetsRule(file)) {
      console.log(`kept     ${file}`);
      continue;
    }
    console.log(`encoded  ${encode(file)}`);
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const named = process.argv.slice(2);
  run(named.length > 0 ? named : musicFiles(fileURLToPath(new URL("../public/sound/music/", import.meta.url))));
}
