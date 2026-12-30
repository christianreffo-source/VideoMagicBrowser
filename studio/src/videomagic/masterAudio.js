// VideoMagic — automatic master audio: loudness normalization and ducking.
//
// Runs on the finished offline mix, so every export path (video, audio-only,
// compatibility recorder) gets the same sound. All maths works on plain
// Float32Array channels and is unit-tested without a browser.

export const LOUDNESS_TARGET_LUFS = -14; // Instagram, YouTube, TikTok, Spotify
const CEILING = 10 ** (-1.5 / 20); // leaves room for the platform's re-encode
const MAX_BOOST_DB = 24;
const DUCK_DB = -12;

const dbToGain = (db) => 10 ** (db / 20);

export function wantsMasterAudio(settings) {
  return settings?.normalizeLoudness === true || settings?.duckMusic === true;
}

function biquad(input, [b0, b1, b2, a1, a2]) {
  const out = new Float32Array(input.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x = input[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

// ITU-R BS.1770 K-weighting for 48 kHz (the mixer's fixed rate).
const K_SHELF = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const K_HIGHPASS = [1, -2, 1, -1.99004745483398, 0.99007225036621];

/** Gated integrated loudness in LUFS; -Infinity for silence. */
export function integratedLoudness(channels, sampleRate = 48_000) {
  const weighted = channels.map((data) => biquad(biquad(data, K_SHELF), K_HIGHPASS));
  const length = channels[0]?.length ?? 0;
  if (!length) return -Infinity;
  const size = Math.min(length, Math.round(sampleRate * 0.4));
  const hop = Math.max(1, Math.round(sampleRate * 0.1));
  const powers = [];
  for (let start = 0; start + size <= length; start += hop) {
    let power = 0;
    for (const data of weighted) {
      let sum = 0;
      for (let i = start; i < start + size; i += 1) sum += data[i] * data[i];
      power += sum / size;
    }
    powers.push(power);
  }
  const lufs = (power) => -0.691 + 10 * Math.log10(power);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const audible = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (!audible.length) return -Infinity;
  const gate = lufs(mean(audible)) - 10;
  return lufs(mean(audible.filter((p) => lufs(p) > gate)));
}

/** Multiplies channels by per-block gains, interpolated between block edges. */
function applyNodes(channels, nodes, block) {
  const length = channels[0].length;
  for (let b = 0; b * block < length; b += 1) {
    const from = nodes[b];
    const step = (nodes[b + 1] - from) / block;
    const end = Math.min(length, (b + 1) * block);
    for (const data of channels) {
      for (let i = b * block, k = 0; i < end; i += 1, k += 1) data[i] *= from + step * k;
    }
  }
}

/** Look-ahead peak limiter: transparent below the ceiling, never above it. */
export function limitPeaks(channels, sampleRate = 48_000, ceiling = CEILING) {
  const block = 64;
  const length = channels[0].length;
  const count = Math.ceil(length / block);
  const need = new Float32Array(count);
  let active = false;
  for (let b = 0; b < count; b += 1) {
    let peak = 0;
    const end = Math.min(length, (b + 1) * block);
    for (const data of channels) {
      for (let i = b * block; i < end; i += 1) peak = Math.max(peak, Math.abs(data[i]));
    }
    need[b] = peak > ceiling ? ceiling / peak : 1;
    if (need[b] < 1) active = true;
  }
  if (!active) return;
  const nodes = new Float32Array(count + 1);
  for (let n = 0; n <= count; n += 1) nodes[n] = Math.min(need[n - 1] ?? 1, need[n] ?? 1);
  const seconds = block / sampleRate;
  const release = dbToGain((6 / 0.08) * seconds); // recovers 6 dB in 80 ms
  const attack = dbToGain((6 / 0.003) * seconds); // eases in over ~3 ms, ahead of the peak
  for (let n = 1; n <= count; n += 1) nodes[n] = Math.min(nodes[n], nodes[n - 1] * release);
  for (let n = count - 1; n >= 0; n -= 1) nodes[n] = Math.min(nodes[n], nodes[n + 1] * attack);
  applyNodes(channels, nodes, block);
}

/** Normalizes in place. Returns the measured loudness before and after. */
export function normalizeLoudness(channels, sampleRate = 48_000, target = LOUDNESS_TARGET_LUFS) {
  const before = integratedLoudness(channels, sampleRate);
  if (!Number.isFinite(before)) return { before, after: before };
  let after = before;
  let boost = 0;
  // Limiting peaks costs a little loudness: measure again and top up.
  for (let pass = 0; pass < 3 && Math.abs(target - after) > 0.2; pass += 1) {
    const step = Math.min(target - after, MAX_BOOST_DB - boost);
    if (Math.abs(step) < 0.05) break;
    boost += step;
    const gain = dbToGain(step);
    for (const data of channels) for (let i = 0; i < data.length; i += 1) data[i] *= gain;
    limitPeaks(channels, sampleRate);
    after = integratedLoudness(channels, sampleRate);
  }
  limitPeaks(channels, sampleRate);
  return { before, after };
}

/** Lowers `music` in place wherever `voice` is active. */
export function duckMusic(music, voice, sampleRate = 48_000, depthDb = DUCK_DB) {
  const length = music[0].length;
  const block = Math.round(sampleRate * 0.01);
  const count = Math.ceil(length / block);
  const level = new Float32Array(count);
  for (let b = 0; b < count; b += 1) {
    const end = Math.min(voice[0].length, (b + 1) * block);
    let sum = 0; let n = 0;
    for (const data of voice) {
      for (let i = b * block; i < end; i += 1) { sum += data[i] * data[i]; n += 1; }
    }
    level[b] = n ? 10 * Math.log10(sum / n + 1e-12) : -120;
  }
  // The threshold follows the recording: room noise must not hold music down.
  const loud = Float32Array.from(level).sort()[Math.floor(count * 0.95)];
  const threshold = Math.max(-50, loud - 22);
  const target = new Float32Array(count + 1).fill(1);
  const low = dbToGain(depthDb);
  const lead = 12; // 120 ms before the first word
  const hold = 35; // bridges natural gaps between words
  for (let b = 0; b < count; b += 1) {
    if (level[b] <= threshold) continue;
    target.fill(low, Math.max(0, b - lead), Math.min(count + 1, b + hold));
  }
  const up = dbToGain((-depthDb / 0.6) * 0.01);
  const down = dbToGain((-depthDb / 0.2) * 0.01);
  for (let n = 1; n <= count; n += 1) target[n] = Math.min(target[n], target[n - 1] * up);
  for (let n = count - 1; n >= 0; n -= 1) target[n] = Math.min(target[n], target[n + 1] * down);
  applyNodes(music, target, block);
}

const channelsOf = (buffer) => Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));

/**
 * Wraps the upstream mixer: `mix(params)` renders one offline AudioBuffer.
 * Voice and music are rendered separately only when ducking needs both.
 */
export async function renderMasterMix(mix, params) {
  const { normalizeLoudness: normalize, duckMusic: duck } = params.exportSettings;
  let buffer;
  if (duck && params.musicBlob) {
    const voice = await mix({ ...params, musicBlob: null });
    const music = await mix({ ...params, voiceAudioSegments: [], sourceAudioBlob: null });
    if (voice && music) {
      const voiceData = channelsOf(voice);
      const musicData = channelsOf(music);
      duckMusic(musicData, voiceData, voice.sampleRate);
      musicData.forEach((data, channel) => {
        const out = voiceData[channel];
        for (let i = 0; i < out.length; i += 1) out[i] += data[i];
      });
      limitPeaks(voiceData, voice.sampleRate);
    }
    buffer = voice ?? music;
  } else {
    buffer = await mix(params);
  }
  if (buffer && normalize) normalizeLoudness(channelsOf(buffer), buffer.sampleRate);
  return buffer;
}

/**
 * The compatibility recorder plays tracks live instead of using the mixer.
 * Give it one finished track so both export paths sound the same.
 */
export async function withMasteredAudio(mix, options) {
  if (!wantsMasterAudio(options.exportSettings)) return options;
  const buffer = await mix(options);
  if (!buffer) return options;
  const { encodeAudioBufferAsWav } = await import("../lib/media.js");
  return {
    ...options,
    audioBlob: null,
    sourceAudioBlob: null,
    sourceAudioSegments: [],
    musicBlob: null,
    musicSegments: [],
    voiceVolume: 1,
    voiceAudioSegments: [{
      id: "videomagic-master",
      blob: encodeAudioBufferAsWav(buffer),
      start: Number(options.timelineOffset) || 0,
      duration: buffer.duration,
      sourceStart: 0,
      sourceDuration: buffer.duration,
      volume: 1,
    }],
  };
}
