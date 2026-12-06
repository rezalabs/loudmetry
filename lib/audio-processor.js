/**
 * LUFSAnalyzer implements the ITU-R BS.1770-5 specification for measuring
 * audio loudness and true peak levels.
 *
 * Features:
 * - K-Weighting Filter (RLB high-pass ~38 Hz, head-model high shelf ~1681 Hz)
 * - Gated Integrated Loudness (Absolute and Relative Gating)
 * - True Peak Detection (4x Oversampling via Polyphase FIR)
 * - Loudness Range (LRA) according to EBU Tech 3342
 */
export class LUFSAnalyzer {
  // ITU-R BS.1770-5 Constants
  static BLOCK_SIZE_MOMENTARY = 0.4;
  static BLOCK_SIZE_SHORT_TERM = 3.0;
  static BLOCK_STEP = 0.1;
  static ABSOLUTE_THRESHOLD_LUFS = -70;
  static RELATIVE_THRESHOLD_LU = -10;
  static LRA_RELATIVE_THRESHOLD_LU = -20;
  static DC_REMOVAL_COEFFICIENT = 0.9997;

  /**
   * @param {AudioBuffer} audioBuffer - Decoded audio data. Tests pass an
   *   AudioBufferStub with the same interface.
   */
  constructor(audioBuffer) {
    this.audioBuffer = audioBuffer;
    this.sampleRate = audioBuffer.sampleRate;
    this.numberOfChannels = audioBuffer.numberOfChannels;
    this.length = audioBuffer.length;

    // BS.1770-5 Annex 2: 4x Oversampling coefficients (12 taps per phase)
    // Stored as [Phase][Tap] for strict alignment with the standard
    this.polyphaseFilters = [
      // Phase 0
      [
        0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875,
        0.1373291015625, 0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125,
        0.014892578125, -0.00830078125,
      ],
      // Phase 1
      [
        -0.0291748046875, 0.029296875, -0.0517578125, 0.089111328125, -0.16650390625,
        0.465087890625, 0.77978515625, -0.2003173828125, 0.1015625, -0.0582275390625,
        0.0330810546875, -0.0189208984375,
      ],
      // Phase 2
      [
        -0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625, -0.2003173828125,
        0.77978515625, 0.465087890625, -0.16650390625, 0.089111328125, -0.0517578125, 0.029296875,
        -0.0291748046875,
      ],
      // Phase 3
      [
        -0.00830078125, 0.014892578125, -0.026611328125, 0.047607421875, -0.102294921875,
        0.97216796875, 0.1373291015625, -0.0594482421875, 0.033203125, -0.0196533203125,
        0.010986328125, 0.001708984375,
      ],
    ];

    this.gatingBlockStep = Math.floor(this.sampleRate * LUFSAnalyzer.BLOCK_STEP);
    this.channelWeights = this.getChannelWeights();
  }

  /**
   * Returns channel weights according to BS.1770-5.
   * Surround channels (Ls, Rs) are weighted by +1.5dB (1.4125).
   * LFE channel is muted (0.0).
   * @returns {number[]}
   * @throws {Error} If the buffer has more than 6 channels (above 5.1).
   */
  getChannelWeights() {
    const W_0dB = 1.0;
    const W_1_5dB = 1.412537544622754; // 10^(1.5/10)
    const W_Mute = 0.0;

    switch (this.numberOfChannels) {
      case 1:
        return [W_0dB];
      case 2:
        return [W_0dB, W_0dB];
      case 3:
        return [W_0dB, W_0dB, W_0dB];
      case 4:
        return [W_0dB, W_0dB, W_1_5dB, W_1_5dB];
      case 5:
        return [W_0dB, W_0dB, W_0dB, W_1_5dB, W_1_5dB];
      case 6: // 5.1 ITU Order (L, R, C, LFE, Ls, Rs)
        return [W_0dB, W_0dB, W_0dB, W_Mute, W_1_5dB, W_1_5dB];
      default:
        throw new Error(
          `UNSUPPORTED CHANNEL CONFIGURATION: ${this.numberOfChannels} CHANNELS. EXPECTED 1 TO 6.`,
        );
    }
  }

  /**
   * Executes the full loudness analysis workflow.
   * @param {function(number, string): void} [progressCallback] - Callback for progress updates
   * @returns {Promise<Object>} Results containing integrated loudness, true peak, LRA, and
   *   the short-term loudness series
   */
  async analyze(progressCallback = null) {
    const report = (p, s) => {
      if (progressCallback) progressCallback(p, s);
    };

    try {
      await new Promise((resolve) => setTimeout(resolve, 0));

      if (!this.audioBuffer || this.length === 0) {
        throw new Error('INVALID OR EMPTY AUDIO BUFFER');
      }

      // Input Validation: Check for NaN/Infinity in a subset of samples
      const checkData = this.audioBuffer.getChannelData(0);
      for (let i = 0; i < Math.min(checkData.length, 1000); i++) {
        if (isNaN(checkData[i]) || !isFinite(checkData[i])) {
          throw new Error('MALFORMED AUDIO DATA DETECTED (NaN/INF)');
        }
      }

      report(0, 'INITIALIZING ANALYSIS...');

      try {
        report(10, 'APPLYING K-WEIGHTING...');
        const filteredChannels = this.applyKWeighting();

        report(30, 'CALCULATING MOMENTARY LOUDNESS...');
        const momentaryLoudnessBlocks = this.calculateBlockLoudness(
          filteredChannels,
          LUFSAnalyzer.BLOCK_SIZE_MOMENTARY,
        );

        report(50, 'APPLYING GATING...');
        const integratedLoudness = this.calculateIntegratedLoudness(momentaryLoudnessBlocks);

        report(65, 'DETECTING TRUE PEAKS (POLYPHASE FIR)...');
        const truePeak = await this.calculateTruePeak(report);

        report(85, 'CALCULATING SHORT-TERM LOUDNESS...');
        const shortTermLoudnessBlocks = this.calculateBlockLoudness(
          filteredChannels,
          LUFSAnalyzer.BLOCK_SIZE_SHORT_TERM,
        );

        report(95, 'CALCULATING LOUDNESS RANGE...');
        const loudnessRange = this.calculateLoudnessRange(shortTermLoudnessBlocks);

        report(100, 'ANALYSIS COMPLETE');

        return {
          integratedLoudness,
          truePeak,
          loudnessRange,
          // One value per BLOCK_STEP, each measuring the BLOCK_SIZE_SHORT_TERM
          // window that starts at that step. Silent blocks are -Infinity.
          shortTermLoudness: shortTermLoudnessBlocks.map((b) => b.loudness),
          sampleRate: this.sampleRate,
          channels: this.numberOfChannels,
        };
      } catch (dspError) {
        console.error('DSP Processing Error:', dspError);
        throw new Error(`DSP PROCESSING FAILED: ${dspError.message}`);
      }
    } catch (error) {
      console.error('Analysis Error:', error);
      throw error;
    }
  }

  /**
   * Applies the two-stage K-weighting filter to all channels.
   * @returns {Float32Array[]} K-weighted channel data
   */
  applyKWeighting() {
    const filteredChannels = [];
    const highPassCoeffs = this.getHighPassCoefficients();
    const highShelfCoeffs = this.getHighShelfCoefficients();

    for (let ch = 0; ch < this.numberOfChannels; ch++) {
      const channelData = this.audioBuffer.getChannelData(ch);
      const highPassFiltered = this.biquadFilter(channelData, ...highPassCoeffs);
      const highShelfFiltered = this.biquadFilter(highPassFiltered, ...highShelfCoeffs);
      filteredChannels.push(highShelfFiltered);
    }

    return filteredChannels;
  }

  /**
   * Generates the 2nd-order high-pass (RLB) coefficients for K-weighting.
   * fc ≈ 38.13 Hz.
   * Corresponds to the second stage of the pre-filter in BS.1770-5 Annex 1.
   * @returns {number[]} [b0, b1, b2, a1, a2]
   */
  getHighPassCoefficients() {
    const fs = this.sampleRate;
    const f0 = 38.13547087602444;
    const Q = 0.5003270373238773;

    const K = Math.tan((Math.PI * f0) / fs);
    const K_K = K * K;
    const K_Q = K / Q;
    const norm = 1 / (1 + K_Q + K_K);

    const b0 = 1 * norm;
    const b1 = -2 * norm;
    const b2 = 1 * norm;
    const a1 = 2 * (K_K - 1) * norm;
    const a2 = (1 - K_Q + K_K) * norm;

    return [b0, b1, b2, a1, a2];
  }

  /**
   * Generates the high-shelf pre-filter (head model) coefficients for K-weighting.
   * fc ≈ 1681 Hz, G ≈ +4 dB.
   * Corresponds to the first stage of the pre-filter in BS.1770-5 Annex 1.
   * @returns {number[]} [b0, b1, b2, a1, a2]
   */
  getHighShelfCoefficients() {
    const fs = this.sampleRate;
    const f0 = 1681.974450955533;
    const G = 3.999843853973347;
    const Q = 0.7071752369554196;

    const K = Math.tan((Math.PI * f0) / fs);
    const Vh = Math.pow(10, G / 20);
    const Vb = Math.pow(Vh, 0.4996667741545416);

    const K_K = K * K;
    const K_Q = K / Q;
    const norm = 1 / (1 + K_Q + K_K);

    const b0 = (Vh + Vb * K_Q + K_K) * norm;
    const b1 = 2 * (K_K - Vh) * norm;
    const b2 = (Vh - Vb * K_Q + K_K) * norm;
    const a1 = 2 * (K_K - 1) * norm;
    const a2 = (1 - K_Q + K_K) * norm;

    return [b0, b1, b2, a1, a2];
  }

  /**
   * Implements a biquad filter using Direct Form II Transposed (DF2T).
   * DF2T uses only two state variables and has better numerical properties
   * than Direct Form I for floating-point IIR filters.
   * Includes denormal flushing to prevent CPU performance issues.
   * @param {Float32Array} input - Input signal
   * @param {number} b0, b1, b2 - Feedforward coefficients
   * @param {number} a1, a2 - Feedback coefficients
   * @returns {Float32Array} Filtered signal
   */
  biquadFilter(input, b0, b1, b2, a1, a2) {
    const output = new Float32Array(input.length);
    let x1 = 0.0;
    let x2 = 0.0;
    let y0 = 0.0;

    const DENORMAL_FLUSH = 1e-20;

    for (let i = 0; i < input.length; i++) {
      const x0 = input[i];

      y0 = b0 * x0 + x1;
      x1 = b1 * x0 - a1 * y0 + x2;
      x2 = b2 * x0 - a2 * y0;

      // Flush denormals to zero to prevent CPU performance hits
      if (Math.abs(x1) < DENORMAL_FLUSH) x1 = 0;
      if (Math.abs(x2) < DENORMAL_FLUSH) x2 = 0;
      if (Math.abs(y0) < DENORMAL_FLUSH) y0 = 0;

      output[i] = y0;
    }

    return output;
  }

  /**
   * Calculates loudness for overlapping time blocks.
   * @param {Float32Array[]} filteredChannels - K-weighted audio channels
   * @param {number} windowSizeInSeconds - Block duration (0.4s for momentary, 3.0s for short-term)
   * @returns {Array<Object>} Array of block loudness and weighted power (z)
   */
  calculateBlockLoudness(filteredChannels, windowSizeInSeconds) {
    const windowSizeInSamples = Math.round(windowSizeInSeconds * this.sampleRate);
    const blocks = [];
    const step = this.gatingBlockStep;

    for (
      let startSample = 0;
      startSample <= this.length - windowSizeInSamples;
      startSample += step
    ) {
      const endSample = startSample + windowSizeInSamples;
      let sumWeightedMeanSquares = 0;
      let activeChannels = 0;

      for (let ch = 0; ch < this.numberOfChannels; ch++) {
        if (this.channelWeights[ch] === 0) continue;

        const channelData = filteredChannels[ch];
        let sumSquares = 0;

        for (let i = startSample; i < endSample; i++) {
          const s = channelData[i];
          sumSquares += s * s;
        }

        const meanSquare = sumSquares / windowSizeInSamples;
        sumWeightedMeanSquares += this.channelWeights[ch] * meanSquare;
        activeChannels++;
      }

      if (activeChannels === 0 || sumWeightedMeanSquares <= 0) {
        blocks.push({ loudness: -Infinity, z: 0 });
        continue;
      }

      const loudness = -0.691 + 10 * Math.log10(sumWeightedMeanSquares);
      blocks.push({ loudness, z: sumWeightedMeanSquares });
    }

    return blocks;
  }

  /**
   * Calculates the gated integrated loudness from momentary blocks.
   * Follows the two-stage gating process (Absolute @ -70 LUFS, then Relative @ -10 LU).
   * @param {Array<Object>} momentaryLoudnessBlocks
   * @returns {number} Integrated loudness in LUFS
   */
  calculateIntegratedLoudness(momentaryLoudnessBlocks) {
    if (momentaryLoudnessBlocks.length === 0) return -Infinity;

    const absoluteGated = momentaryLoudnessBlocks.filter(
      (b) => b.loudness > LUFSAnalyzer.ABSOLUTE_THRESHOLD_LUFS,
    );

    if (absoluteGated.length === 0) return -Infinity;

    const meanZAbsolute = absoluteGated.reduce((sum, b) => sum + b.z, 0) / absoluteGated.length;
    const meanLoudnessAbsolute = -0.691 + 10 * Math.log10(meanZAbsolute);

    const relativeThresholdValue = meanLoudnessAbsolute + LUFSAnalyzer.RELATIVE_THRESHOLD_LU;
    const relativeGated = absoluteGated.filter((b) => b.loudness > relativeThresholdValue);

    if (relativeGated.length === 0) return -Infinity;

    const finalMeanZ = relativeGated.reduce((sum, b) => sum + b.z, 0) / relativeGated.length;

    if (finalMeanZ <= 0) return -Infinity;
    return -0.691 + 10 * Math.log10(finalMeanZ);
  }

  /**
   * Scans for the maximum True Peak level across all channels.
   * @param {function} report - Progress reporting callback
   * @returns {Promise<number>} Maximum True Peak in dBTP
   */
  async calculateTruePeak(report) {
    let maxTruePeak = 0;

    for (let ch = 0; ch < this.numberOfChannels; ch++) {
      report(65 + (ch / this.numberOfChannels) * 20, `SCANNING CH ${ch + 1} TRUE PEAK...`);

      // BS.1770-5 requires DC removal before True Peak measurement
      const rawData = this.audioBuffer.getChannelData(ch);
      const channelData = this.removeDC(rawData);

      // For very long files, we process in chunks to keep UI responsive.
      // CONTEXT samples from the previous chunk are prepended to each chunk so
      // the polyphase filter has real left-context at every chunk boundary and
      // does not substitute zeros, which would underestimate peaks by up to
      // ~0.24 dB in the 6-sample stitching zone.
      const CHUNK_SIZE = 1000000;
      const CONTEXT = 6; // polyphase filter half-width (tapsPerPhase / 2)
      let channelMax = 0;

      for (let start = 0; start < channelData.length; start += CHUNK_SIZE) {
        const end = Math.min(start + CHUNK_SIZE, channelData.length);
        const extStart = Math.max(0, start - CONTEXT);
        const chunk = channelData.subarray(extStart, end);
        // skipSamples: context samples provide filter history but must not be
        // re-evaluated for peaks. Their True Peak was already measured in the
        // previous iteration where they had correct left-context.
        const skipSamples = start - extStart;
        const chunkPeak = this.findChannelTruePeakPolyphase(chunk, skipSamples);

        if (chunkPeak > channelMax) channelMax = chunkPeak;

        // Yield to main thread
        if (channelData.length > CHUNK_SIZE) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (channelMax > maxTruePeak) {
        maxTruePeak = channelMax;
      }
    }

    if (maxTruePeak <= 0) return -Infinity;
    return 20 * Math.log10(maxTruePeak);
  }

  /**
   * Removes DC offset using a simple one-pole High-Pass Filter (fc ~2Hz).
   * @param {Float32Array} input - Input signal
   * @returns {Float32Array} DC-free signal
   */
  removeDC(input) {
    const output = new Float32Array(input.length);
    let lastIn = 0;
    let lastOut = 0;
    const R = LUFSAnalyzer.DC_REMOVAL_COEFFICIENT;

    for (let i = 0; i < input.length; i++) {
      const current = input[i];
      const out = current - lastIn + R * lastOut;

      output[i] = out;

      lastIn = current;
      lastOut = out;
    }

    return output;
  }

  /**
   * Optimized True Peak detection using polyphase FIR filters with pre-padding.
   * Matches the 4x oversampling requirement of ITU-R BS.1770-5 Annex 2.
   * @param {Float32Array} input - Input signal (may include leading context samples)
   * @param {number} skipSamples - Number of leading samples used only for filter
   *   history; their peak values are not included in the returned maximum. Pass 0
   *   (default) to evaluate every sample.
   * @returns {number} Maximum peak found (linear)
   */
  findChannelTruePeakPolyphase(input, skipSamples = 0) {
    const len = input.length;
    const filters = this.polyphaseFilters;
    const numPhases = 4;
    const tapsPerPhase = 12;
    const padding = 6; // To center the 12-tap window (tapsPerPhase / 2)

    // Pre-pad input to avoid boundary checks in hot loop
    const padded = new Float32Array(len + 2 * padding);
    padded.set(input, padding);

    let maxVal = 0;

    // Start the peak search after the context region so context samples only
    // seed the filter state and are not double-counted against a prior chunk.
    for (let i = padding + skipSamples; i < len + padding; i++) {
      const absInput = Math.abs(padded[i]);
      if (absInput > maxVal) maxVal = absInput;

      for (let p = 0; p < numPhases; p++) {
        let sum = 0;
        const phaseCoeffs = filters[p];

        // Hot loop optimized: no boundary checks
        for (let k = 0; k < tapsPerPhase; k++) {
          sum += padded[i - k + padding] * phaseCoeffs[k];
        }

        const absSum = Math.abs(sum);
        if (absSum > maxVal) maxVal = absSum;
      }
    }

    return maxVal;
  }

  /**
   * Calculates the Loudness Range (LRA) according to EBU Tech 3342.
   * Uses 10th and 95th percentiles of gated short-term blocks.
   * @param {Array<Object>} shortTermBlocks - 3-second loudness blocks
   * @returns {number} Loudness range in LU
   */
  calculateLoudnessRange(shortTermBlocks) {
    if (shortTermBlocks.length < 2) return 0.0;

    const absoluteGated = shortTermBlocks.filter(
      (b) => b.loudness > LUFSAnalyzer.ABSOLUTE_THRESHOLD_LUFS,
    );
    if (absoluteGated.length < 2) return 0.0;

    const meanZ = absoluteGated.reduce((sum, b) => sum + b.z, 0) / absoluteGated.length;
    const meanLoudness = -0.691 + 10 * Math.log10(meanZ);

    const relativeThreshold = meanLoudness + LUFSAnalyzer.LRA_RELATIVE_THRESHOLD_LU;
    const relativeGated = absoluteGated.filter((b) => b.loudness > relativeThreshold);

    if (relativeGated.length < 2) return 0.0;

    const sorted = relativeGated.map((b) => b.loudness).sort((a, b) => a - b);
    const n = sorted.length;

    // EBU Tech 3342 nearest-rank percentile (0-indexed):
    //   index = ceil(p * n) - 1
    // Using (n-1) as the scale is off-by-one relative to this formula.
    const idxLow = Math.ceil(n * 0.1) - 1;
    const idxHigh = Math.ceil(n * 0.95) - 1;

    const low = sorted[idxLow];
    const high = sorted[idxHigh];

    return high - low;
  }
}
