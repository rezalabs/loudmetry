import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LUFSAnalyzer } from '../lib/audio-processor.js';
import { AudioBufferStub } from '../lib/audio-context-stub.js';

const SURROUND_WEIGHT = 1.412537544622754; // +1.5 dB

function buffer(numberOfChannels) {
  return new AudioBufferStub({ length: 48000, numberOfChannels, sampleRate: 48000 });
}

test('analysis accepts every supported channel count up to 5.1', () => {
  for (const numberOfChannels of [1, 2, 3, 4, 5, 6]) {
    const analyzer = new LUFSAnalyzer(buffer(numberOfChannels));
    assert.equal(
      analyzer.channelWeights.length,
      numberOfChannels,
      `${numberOfChannels} channels should produce one weight per channel`,
    );
  }
});

test('analysis rejects channel counts above 5.1', () => {
  for (const numberOfChannels of [7, 8, 12]) {
    assert.throws(
      () => new LUFSAnalyzer(buffer(numberOfChannels)),
      /UNSUPPORTED CHANNEL CONFIGURATION/,
      `${numberOfChannels} channels should be rejected`,
    );
  }
});

test('5.1 weighting mutes the LFE and boosts the surround channels', () => {
  const analyzer = new LUFSAnalyzer(buffer(6));
  assert.deepEqual(analyzer.channelWeights.slice(0, 3), [1, 1, 1]);
  assert.equal(analyzer.channelWeights[3], 0);
  assert.equal(analyzer.channelWeights[4], SURROUND_WEIGHT);
  assert.equal(analyzer.channelWeights[5], SURROUND_WEIGHT);
});
