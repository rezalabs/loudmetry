import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LUFSAnalyzer } from '../lib/audio-processor.js';
import { AudioBufferStub } from '../lib/audio-context-stub.js';

const SAMPLE_RATE = 48000;

function sineBuffer(seconds, amplitude) {
  const buffer = new AudioBufferStub({
    length: seconds * SAMPLE_RATE,
    numberOfChannels: 1,
    sampleRate: SAMPLE_RATE,
  });
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = amplitude * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
  }
  return buffer;
}

test('analysis returns one short-term loudness value per 100 ms step after the first 3 s', async () => {
  const results = await new LUFSAnalyzer(sineBuffer(10, 0.25)).analyze();

  assert.ok(Array.isArray(results.shortTermLoudness), 'shortTermLoudness must be an array');
  // Blocks start every 100 ms while a full 3 s window still fits: (10 - 3) / 0.1 + 1.
  assert.equal(results.shortTermLoudness.length, 71);
});

test('short-term values of a steady tone match its integrated loudness', async () => {
  const results = await new LUFSAnalyzer(sineBuffer(10, 0.25)).analyze();

  for (const value of results.shortTermLoudness) {
    assert.ok(
      Math.abs(value - results.integratedLoudness) < 0.05,
      `${value} drifts from integrated`,
    );
  }
});

test('files shorter than one short-term window return an empty series', async () => {
  const results = await new LUFSAnalyzer(sineBuffer(2, 0.25)).analyze();
  assert.deepEqual(results.shortTermLoudness, []);
});
