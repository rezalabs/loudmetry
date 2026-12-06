/**
 * Decodes a sequence of bytes from a DataView as an ASCII string.
 * Used for parsing binary file format identifiers (magic bytes) and metadata fields.
 * @param {DataView} dataView - Binary data container
 * @param {number} offset - Byte offset to start reading from
 * @param {number} length - Number of bytes to read
 * @returns {string} Decoded ASCII string
 */
function getString(dataView, offset, length) {
  let str = '';
  for (let i = 0; i < length; i++) {
    str += String.fromCharCode(dataView.getUint8(offset + i));
  }
  return str;
}

/**
 * Reads a 24-bit unsigned integer in big-endian byte order.
 * FLAC metadata blocks and other audio formats use 24-bit length fields.
 * @param {DataView} dataView - Binary data container
 * @param {number} offset - Byte offset of the 24-bit value
 * @returns {number} Unsigned 24-bit integer
 */
function getUint24BE(dataView, offset) {
  return (
    (dataView.getUint8(offset) << 16) |
    (dataView.getUint8(offset + 1) << 8) |
    dataView.getUint8(offset + 2)
  );
}

/**
 * Reads a 28-bit sync-safe integer from four bytes.
 * ID3v2 tag headers use sync-safe encoding where only the lower 7 bits of
 * each byte carry data (bit 7 is always 0). This ensures the sync byte 0xFF
 * never appears in header data and prevents accidental frame sync emulation.
 * @param {DataView} dataView - Binary data container
 * @param {number} offset - Byte offset of the 4-byte sync-safe integer
 * @returns {number} Decoded 28-bit integer
 */
function getSyncSafeInt(dataView, offset) {
  return (
    (dataView.getUint8(offset) << 21) |
    (dataView.getUint8(offset + 1) << 14) |
    (dataView.getUint8(offset + 2) << 7) |
    dataView.getUint8(offset + 3)
  );
}

/**
 * Parses the header of a WAV file to extract the sample rate.
 * Validates the RIFF container and WAVE/'fmt ' chunk signatures before reading.
 * @param {DataView} dataView - Binary data covering at least the first 28 bytes
 * @returns {Object|null} { sampleRate } or null if parsing fails
 */
function parseWAV(dataView) {
  try {
    if (getString(dataView, 8, 4) !== 'WAVE') return null;
    if (getString(dataView, 12, 4) !== 'fmt ') return null;

    const sampleRate = dataView.getUint32(24, true);
    return { sampleRate };
  } catch (e) {
    console.error('Error parsing WAV header:', e);
    return null;
  }
}

/**
 * Parses the STREAMINFO metadata block of a FLAC file to extract the sample rate.
 * Walks through FLAC metadata blocks (type 0 = STREAMINFO) while enforcing a
 * block count limit to guard against malformed files with infinite block chains.
 * @param {DataView} dataView - Binary data covering at least the first ~50 bytes
 * @returns {Object|null} { sampleRate } or null if parsing fails
 */
function parseFLAC(dataView) {
  try {
    let offset = 4;
    let lastBlock = false;
    let blocksRead = 0;
    const MAX_BLOCKS = 100; // Limit blocks to prevent infinite loops

    while (!lastBlock && blocksRead < MAX_BLOCKS) {
      blocksRead++;
      const header = dataView.getUint8(offset);
      lastBlock = (header & 0x80) === 0x80;
      const blockType = header & 0x7f;
      const blockLength = getUint24BE(dataView, offset + 1);

      if (blockType === 0) {
        const blockDataOffset = offset + 4;
        if (blockDataOffset + 12 >= dataView.byteLength) return null;
        const byte1 = dataView.getUint8(blockDataOffset + 10);
        const byte2 = dataView.getUint8(blockDataOffset + 11);
        const byte3 = dataView.getUint8(blockDataOffset + 12);

        const sampleRate = (byte1 << 12) | (byte2 << 4) | (byte3 >> 4);
        return { sampleRate };
      }

      offset += 4 + blockLength;
      if (offset > dataView.byteLength - 4) return null;
    }
    return null;
  } catch (e) {
    console.error('Error parsing FLAC header:', e);
    return null;
  }
}

const MP3_SAMPLE_RATES = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]];

/**
 * Parses an MP3 file to extract the sample rate by scanning for valid frame sync bytes.
 * Skips past any ID3v2 tag header at the start of the file, then scans for
 * the MPEG frame sync pattern (0xFFE0) to locate the first valid audio frame.
 * A scan limit prevents excessive iteration through non-MP3 data.
 * @param {DataView} dataView - Binary data covering at least the first ~64 KB
 * @returns {Object|null} { sampleRate } or null if no frame header is found
 */
function parseMP3(dataView) {
  try {
    let offset = 0;

    if (dataView.byteLength > 10 && getString(dataView, 0, 3) === 'ID3') {
      const tagSize = getSyncSafeInt(dataView, 6);
      offset = tagSize + 10;
    }

    const maxScan = Math.min(dataView.byteLength - 4, offset + 65536);
    let iterations = 0;
    const MAX_ITERATIONS = 65536;

    while (offset < maxScan && iterations < MAX_ITERATIONS) {
      iterations++;
      if (dataView.getUint8(offset) === 0xff && (dataView.getUint8(offset + 1) & 0xe0) === 0xe0) {
        const byte1 = dataView.getUint8(offset + 1);
        const byte2 = dataView.getUint8(offset + 2);

        const mpegVersionBits = (byte1 >> 3) & 0x03;
        const sampleRateIndex = (byte2 >> 2) & 0x03;

        const versionIndex = [0, null, 2, 3][mpegVersionBits];

        if (versionIndex !== null && MP3_SAMPLE_RATES[versionIndex]) {
          const sampleRate = MP3_SAMPLE_RATES[versionIndex][sampleRateIndex];
          if (sampleRate) {
            return { sampleRate };
          }
        }
      }
      offset++;
    }
    return null;
  } catch (e) {
    console.error('Error parsing MP3 header:', e);
    return null;
  }
}

/**
 * Orchestrates audio format detection and metadata extraction from binary data.
 * Reads the file header identifier bytes to determine the format (RIFF/WAV,
 * fLaC, ID3/MPEG) and dispatches to the appropriate format-specific parser.
 * Only the first 128 KB of the file is scanned, sufficient for header data
 * in all supported formats.
 * @param {ArrayBuffer} arrayBuffer - Raw file data
 * @returns {Promise<Object>} { sampleRate: number | null }
 */
export async function parseAudioMetadata(arrayBuffer) {
  const viewLength = Math.min(arrayBuffer.byteLength, 128 * 1024);
  const dataView = new DataView(arrayBuffer, 0, viewLength);

  if (dataView.byteLength < 12) {
    return { sampleRate: null };
  }

  const magic1 = getString(dataView, 0, 4);

  if (magic1 === 'RIFF') {
    return parseWAV(dataView) || { sampleRate: null };
  }

  if (magic1 === 'fLaC') {
    return parseFLAC(dataView) || { sampleRate: null };
  }

  const magic2 = getString(dataView, 0, 3);
  if (magic2 === 'ID3') {
    return parseMP3(dataView) || { sampleRate: null };
  }

  if (dataView.getUint8(0) === 0xff && (dataView.getUint8(1) & 0xe0) === 0xe0) {
    return parseMP3(dataView) || { sampleRate: null };
  }

  return { sampleRate: null };
}
