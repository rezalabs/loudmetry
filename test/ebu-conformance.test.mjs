import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LUFSAnalyzer } from '../lib/audio-processor.js';
import { AudioBufferStub } from '../lib/audio-context-stub.js';

// EBU Tech 3341 minimum-requirements test signals (Table 1): stereo 1000 Hz
// sine, levels given as per-channel peak in dBFS, tolerance ±0.1 LU.
const SAMPLE_RATE = 48000;
const TONE_HZ = 1000;
const TOLERANCE_LU = 0.1;

/** Builds a stereo tone from [seconds, dBFS] segments. */
function stereoTone(segments) {
  const length = segments.reduce((sum, [seconds]) => sum + Math.round(seconds * SAMPLE_RATE), 0);
  const buffer = new AudioBufferStub({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  let i = 0;
  for (const [seconds, dbfs] of segments) {
    const amplitude = 10 ** (dbfs / 20);
    const end = i + Math.round(seconds * SAMPLE_RATE);
    for (; i < end; i++) {
      const sample = amplitude * Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE);
      left[i] = sample;
      right[i] = sample;
    }
  }
  return buffer;
}

async function integrated(segments) {
  return (await new LUFSAnalyzer(stereoTone(segments)).analyze()).integratedLoudness;
}

function assertWithin(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) <= TOLERANCE_LU,
    `expected ${expected} ±${TOLERANCE_LU}, measured ${actual.toFixed(3)}`,
  );
}

test('Tech 3341 case 1: stereo tone at -23 dBFS reads -23.0 LUFS', async () => {
  const results = await new LUFSAnalyzer(stereoTone([[20, -23]])).analyze();
  assertWithin(results.integratedLoudness, -23);
  for (const value of results.shortTermLoudness) assertWithin(value, -23);
});

test('Tech 3341 case 2: stereo tone at -33 dBFS reads -33.0 LUFS', async () => {
  assertWithin(await integrated([[20, -33]]), -33);
});

test('Tech 3341 case 3: gating ignores the -36 dBFS sections around a -23 dBFS tone', async () => {
  assertWithin(
    await integrated([
      [10, -36],
      [60, -23],
      [10, -36],
    ]),
    -23,
  );
});

test('Tech 3341 case 5: -26/-20/-26 dBFS sequence reads -23.0 LUFS', async () => {
  assertWithin(
    await integrated([
      [20, -26],
      [20.1, -20],
      [20, -26],
    ]),
    -23,
  );
});
