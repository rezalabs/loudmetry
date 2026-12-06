/**
 * A test double for the parts of AudioBuffer that LUFSAnalyzer reads:
 * sampleRate, numberOfChannels, length, and getChannelData. It lets the DSP
 * tests run in Node without a browser AudioContext.
 */

export class AudioBufferStub {
  /**
   * Creates a stub audio buffer backed by Float32Array channels.
   * `getChannelData` falls back to channel 0 for an out-of-range index so tests
   * can stay terse; a browser AudioBuffer throws instead.
   * @param {Object} options
   * @param {number} options.length - Number of samples per channel
   * @param {number} options.numberOfChannels - Number of interleaved channels
   * @param {number} options.sampleRate - Sample rate in Hz
   */
  constructor(options) {
    this.length = options.length;
    this.numberOfChannels = options.numberOfChannels;
    this.sampleRate = options.sampleRate;
    this._channels = Array.from(
      { length: this.numberOfChannels },
      () => new Float32Array(this.length),
    );
  }

  /**
   * Returns the underlying Float32Array for the specified channel index.
   * Falls back to channel 0 if the requested channel exceeds the buffer's
   * channel count. This is a test convenience; AudioBuffer.getChannelData
   * throws for an out-of-range index.
   * @param {number} channel - Zero-based channel index
   * @returns {Float32Array} Channel sample data
   */
  getChannelData(channel) {
    return this._channels[channel] ?? this._channels[0];
  }
}
