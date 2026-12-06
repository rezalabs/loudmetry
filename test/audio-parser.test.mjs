import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAudioMetadata } from '../lib/audio-parser.js';

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function wavHeader(sampleRate) {
  const buffer = Buffer.alloc(44);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(0, 40);
  return buffer;
}

function flacStreamInfo(sampleRate) {
  const buffer = Buffer.alloc(42);
  buffer.write('fLaC', 0);
  buffer.writeUInt8(0x80, 4); // last block, STREAMINFO
  buffer.writeUIntBE(34, 5, 3); // block length
  const data = 8;
  buffer.writeUInt16BE(4096, data); // min block size
  buffer.writeUInt16BE(4096, data + 2); // max block size
  buffer.writeUIntBE(1, data + 4, 3); // min frame size
  buffer.writeUIntBE(1, data + 7, 3); // max frame size
  // Bytes 10 to 12 of STREAMINFO hold the 20-bit sample rate.
  buffer.writeUInt8((sampleRate >> 12) & 0xff, data + 10);
  buffer.writeUInt8((sampleRate >> 4) & 0xff, data + 11);
  buffer.writeUInt8((sampleRate & 0x0f) << 4, data + 12);
  return buffer;
}

test('reads the sample rate from a WAV header', async () => {
  const metadata = await parseAudioMetadata(toArrayBuffer(wavHeader(48000)));
  assert.deepEqual(metadata, { sampleRate: 48000 });
});

test('reads the sample rate from a FLAC STREAMINFO block', async () => {
  const metadata = await parseAudioMetadata(toArrayBuffer(flacStreamInfo(44100)));
  assert.deepEqual(metadata, { sampleRate: 44100 });
});

test('reads the sample rate from the first MPEG frame', async () => {
  const buffer = Buffer.from([
    0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
  const metadata = await parseAudioMetadata(toArrayBuffer(buffer));
  assert.deepEqual(metadata, { sampleRate: 44100 });
});

test('returns a null sample rate for data that is not a supported format', async () => {
  const metadata = await parseAudioMetadata(toArrayBuffer(Buffer.from('not an audio file')));
  assert.deepEqual(metadata, { sampleRate: null });
});

test('returns a null sample rate for a header shorter than the format probes', async () => {
  const metadata = await parseAudioMetadata(toArrayBuffer(Buffer.from('RIFF')));
  assert.deepEqual(metadata, { sampleRate: null });
});
