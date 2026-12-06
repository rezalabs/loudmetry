'use client';

import { useState, useRef, useCallback } from 'react';
import { BROADCAST_TARGETS } from '@/lib/broadcast-targets';
import { formatDuration, formatLevel } from '@/lib/format';
import { LoudnessChart, type LoudnessSeries } from '@/components/LoudnessChart';

// Audio processing modules use browser-only APIs (Web Audio API, decodeAudioData).
// Their types are declared here for type safety, but the actual imports happen
// dynamically inside the event handler to prevent SSR bundle inclusion.
type LUFSAnalyzerModule = typeof import('@/lib/audio-processor');
type AudioParserModule = typeof import('@/lib/audio-parser');

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AnalysisResults {
  integratedLoudness: number;
  truePeak: number;
  loudnessRange: number;
  shortTermLoudness: number[];
  sampleRate: number;
  channels: number;
}

interface AudioFileMetadata {
  sampleRate?: number;
}

interface Note {
  text: string;
  isWarning: boolean;
}

interface DetailItem {
  label: string;
  value: string;
}

type AppState = 'idle' | 'analyzing' | 'results';

type ToastType = 'info' | 'warning' | 'error';

interface Toast {
  id: number;
  message: string;
  type: ToastType;
  fading: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_FILE_SIZE = 200 * 1024 * 1024; // 200 MB
const ALLOWED_MIME_TYPES = new Set([
  'audio/aac',
  'audio/aiff',
  'audio/flac',
  'audio/m4a',
  'audio/mp3',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/vnd.wave',
  'audio/wav',
  'audio/wave',
  'audio/x-aiff',
  'audio/x-flac',
  'audio/x-m4a',
  'audio/x-wav',
]);
const ALLOWED_EXTENSIONS = new Set(['aac', 'aif', 'aiff', 'flac', 'm4a', 'mp3', 'ogg', 'wav']);
const MAX_CHANNELS = 6;
const ANALYSIS_COOLDOWN_MS = 1000;
const TRUE_PEAK_CEILING_DBTP = -1;
const FULL_SCALE_MARGIN_DB = 0.1;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(2)} ${units[i]}`;
}

function formatChannels(channels: number): string {
  const names: Record<number, string> = {
    1: 'Mono',
    2: 'Stereo',
    6: '5.1 surround',
  };
  return names[channels] ?? `${channels} channels`;
}

function getTruePeakNote(truePeak: number): Note {
  if (truePeak > -FULL_SCALE_MARGIN_DB) {
    return { text: 'Within 0.1 dB of full scale', isWarning: true };
  }
  if (truePeak > TRUE_PEAK_CEILING_DBTP) {
    return { text: 'Above −1 dBTP, the usual streaming ceiling', isWarning: true };
  }
  return { text: 'Below the −1 dBTP ceiling', isWarning: false };
}

/** Difference between the measured loudness and a target, rounded to 0.1 LU. */
function describeOffset(measured: number, target: number): string {
  const rounded = Math.round((measured - target) * 10) / 10;
  if (rounded === 0) return 'On target';
  return `${Math.abs(rounded).toFixed(1)} LU ${rounded > 0 ? 'louder' : 'quieter'}`;
}

function isFileAllowed(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const extOk = ALLOWED_EXTENSIONS.has(ext);
  if (!extOk) return false;
  if (!file.type) return true;
  return ALLOWED_MIME_TYPES.has(file.type);
}

// ---------------------------------------------------------------------------
// Toast hook
// ---------------------------------------------------------------------------

function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counterRef = useRef(0);

  const show = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++counterRef.current;
    setToasts((prev) => [...prev, { id, message, type, fading: false }]);

    setTimeout(() => {
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, fading: true } : t)));
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 400);
    }, 5000);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, fading: true } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 400);
  }, []);

  return { toasts, show, dismiss };
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function AnalyzerSection() {
  const [appState, setAppState] = useState<AppState>('idle');
  const [progressPercent, setProgressPercent] = useState(0);
  const [fileName, setFileName] = useState('');
  const [results, setResults] = useState<AnalysisResults | null>(null);
  const [series, setSeries] = useState<LoudnessSeries | null>(null);
  const [details, setDetails] = useState<DetailItem[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [copied, setCopied] = useState(false);

  const { toasts, show: showToast, dismiss: dismissToast } = useToasts();

  const audioContextRef = useRef<AudioContext | null>(null);
  const cancelRef = useRef(false);
  const lastAnalysisTimeRef = useRef(0);
  const currentFileRef = useRef<File | null>(null);
  const lastResultsRef = useRef<AnalysisResults | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAnalyzing = appState === 'analyzing';

  const resetUI = useCallback(() => {
    setAppState('idle');
    setResults(null);
    setSeries(null);
    setDetails([]);
    currentFileRef.current = null;
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const cancelAnalysis = useCallback(() => {
    cancelRef.current = true;
    resetUI();
  }, [resetUI]);

  const processFile = useCallback(
    async (file: File) => {
      if (appState === 'analyzing') {
        showToast('A file is already being measured.', 'warning');
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        showToast('This file is larger than 200 MB.', 'error');
        return;
      }

      if (!isFileAllowed(file)) {
        showToast(
          'This file type isn’t supported. Use WAV, MP3, FLAC, OGG, M4A, AAC, or AIFF.',
          'error',
        );
        return;
      }

      const now = Date.now();
      if (now - lastAnalysisTimeRef.current < ANALYSIS_COOLDOWN_MS) {
        showToast('Wait a moment before measuring another file.', 'warning');
        return;
      }

      const previousAnalysisTime = lastAnalysisTimeRef.current;
      currentFileRef.current = file;
      lastAnalysisTimeRef.current = now;
      cancelRef.current = false;
      setAppState('analyzing');
      setFileName(file.name);
      setProgressPercent(0);

      try {
        // Dynamic import at call site (not module top-level) excludes
        // browser-only Web Audio API code from the SSR bundle.
        const [{ LUFSAnalyzer }, { parseAudioMetadata }] = await Promise.all([
          import('@/lib/audio-processor') as Promise<LUFSAnalyzerModule>,
          import('@/lib/audio-parser') as Promise<AudioParserModule>,
        ]);

        if (cancelRef.current) {
          resetUI();
          return;
        }

        const arrayBuffer = await file.arrayBuffer();
        setProgressPercent(10);

        if (cancelRef.current) {
          resetUI();
          return;
        }

        const metadata = (await parseAudioMetadata(arrayBuffer)) as AudioFileMetadata;

        // Reuse existing AudioContext if sample rate matches, or close and
        // recreate. AudioContext sample rate is immutable after construction.
        const ctx = audioContextRef.current;
        if (ctx && ctx.state !== 'closed') {
          if (metadata.sampleRate && Math.abs(ctx.sampleRate - metadata.sampleRate) > 0.1) {
            await ctx.close();
            audioContextRef.current = null;
          }
        }

        if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
          const opts = metadata.sampleRate ? { sampleRate: metadata.sampleRate } : {};
          audioContextRef.current = new (
            window.AudioContext ??
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          )(opts);
        }

        setProgressPercent(20);
        const audioBuffer = await audioContextRef.current.decodeAudioData(arrayBuffer);

        if (cancelRef.current) {
          resetUI();
          return;
        }

        if (audioBuffer.numberOfChannels > MAX_CHANNELS) {
          // No analysis ran, so restore the previous cooldown and let the user pick another file.
          lastAnalysisTimeRef.current = previousAnalysisTime;
          showToast(
            `This file has ${audioBuffer.numberOfChannels} channels. Loudmetry measures mono through 5.1 (up to ${MAX_CHANNELS} channels).`,
            'error',
          );
          resetUI();
          return;
        }

        setProgressPercent(30);

        const analyzer = new LUFSAnalyzer(audioBuffer);
        const analysisResults = (await analyzer.analyze((progress: number) =>
          setProgressPercent(30 + progress * 0.7),
        )) as unknown as AnalysisResults;

        if (cancelRef.current) {
          resetUI();
          return;
        }

        lastResultsRef.current = analysisResults;
        setResults(analysisResults);
        setSeries({
          values: analysisResults.shortTermLoudness,
          step: LUFSAnalyzer.BLOCK_STEP,
          window: LUFSAnalyzer.BLOCK_SIZE_SHORT_TERM,
          duration: audioBuffer.duration,
        });
        setDetails([
          { label: 'Sample rate', value: `${audioBuffer.sampleRate.toLocaleString()} Hz` },
          { label: 'Channels', value: formatChannels(audioBuffer.numberOfChannels) },
          { label: 'Duration', value: formatDuration(audioBuffer.duration) },
          { label: 'File size', value: formatFileSize(file.size) },
          { label: 'File type', value: file.type || 'Unknown' },
          { label: 'Last modified', value: new Date(file.lastModified).toLocaleString() },
          { label: 'Total samples', value: audioBuffer.length.toLocaleString() },
        ]);

        setAppState('results');
      } catch (error) {
        console.error('Error processing audio:', error);
        showToast(
          'Couldn’t measure this file. It may be damaged or use an encoding the browser cannot decode.',
          'error',
        );
        resetUI();
      }
    },
    [appState, showToast, resetUI],
  );

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  const handleChooseFile = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!isAnalyzing) setIsDragOver(true);
    },
    [isAnalyzing],
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    // Moving between child elements fires dragleave on the parent; only leaving
    // the drop area itself ends the drag-over state.
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      if (isAnalyzing) {
        showToast('A file is already being measured.', 'warning');
        return;
      }
      const file = e.dataTransfer.files[0];
      if (file) processFile(file);
    },
    [isAnalyzing, processFile, showToast],
  );

  const handleCopyResults = useCallback(() => {
    const r = lastResultsRef.current;
    const f = currentFileRef.current;
    if (!r || !f) return;

    const text = [
      'LOUDMETRY ANALYSIS REPORT',
      '----------------------------',
      `File: ${f.name}`,
      `Integrated: ${r.integratedLoudness.toFixed(2)} LUFS`,
      `True Peak: ${r.truePeak.toFixed(2)} dBTP`,
      `Loudness Range: ${r.loudnessRange.toFixed(2)} LU`,
      '----------------------------',
      `Sample Rate: ${r.sampleRate} Hz`,
      `Channels: ${r.channels}`,
      `Generated at: ${new Date().toLocaleString()}`,
    ].join('\n');

    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => showToast('Couldn’t copy the results.', 'error'),
    );
  }, [showToast]);

  // Silent or fully gated files measure -Infinity, which has no meaningful target offset.
  const measuredLoudness =
    results !== null && Number.isFinite(results.integratedLoudness)
      ? results.integratedLoudness
      : null;
  const truePeakNote = results !== null ? getTruePeakNote(results.truePeak) : null;

  return (
    <>
      <div className="toast-container" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}${toast.fading ? ' fade-out' : ''}`}>
            <span>{toast.message}</span>
            <button
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              &times;
            </button>
          </div>
        ))}
      </div>

      <div className="container">
        <header className="intro">
          <h1 className="intro-title">Measure the loudness of an audio file</h1>
          <p className="intro-lead">
            Integrated loudness, true peak, and loudness range, measured to{' '}
            <span className="nowrap">ITU-R BS.1770-5</span>. Your file never leaves this device.
          </p>
        </header>

        <div
          className="analyzer"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <LoudnessChart
            mode={appState}
            progress={progressPercent}
            isDragOver={isDragOver}
            series={series}
            integrated={results?.integratedLoudness ?? null}
          >
            {appState === 'idle' && (
              <div className="drop-prompt">
                <p className="drop-title">
                  {isDragOver ? 'Release to measure' : 'Drop an audio file on the paper'}
                </p>
                <button className="button button-primary" onClick={handleChooseFile}>
                  Choose a file
                </button>
                <p className="drop-note">
                  WAV, MP3, FLAC, OGG, M4A, AAC, or AIFF, up to 200 MB. Mono through 5.1.
                </p>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".wav,.mp3,.flac,.ogg,.m4a,.aac,.aif,.aiff,audio/wav,audio/x-wav,audio/mpeg,audio/flac,audio/x-flac,audio/ogg,audio/aac,audio/mp4,audio/aiff,audio/x-aiff"
                  hidden
                  aria-label="Upload audio file"
                  onChange={handleFileInputChange}
                />
              </div>
            )}
          </LoudnessChart>

          {appState === 'analyzing' && (
            <div className="caption">
              <p className="caption-text">
                Measuring <span className="file-name">{fileName}</span>
              </p>
              <button className="button" onClick={cancelAnalysis}>
                Cancel
              </button>
            </div>
          )}

          {appState === 'results' && results !== null && truePeakNote !== null && (
            <>
              <div className="caption">
                <p className="caption-text file-name">{fileName}</p>
                <div className="caption-actions">
                  <button className="button" onClick={handleCopyResults} aria-live="polite">
                    {copied ? 'Copied' : 'Copy results'}
                  </button>
                  <button className="button button-primary" onClick={resetUI}>
                    Measure another file
                  </button>
                </div>
              </div>

              <dl className="readings">
                <div className="reading">
                  <dt>Integrated loudness</dt>
                  <dd>
                    <span className="reading-value">
                      {formatLevel(results.integratedLoudness, 2)}
                    </span>{' '}
                    <span className="reading-unit">LUFS</span>
                  </dd>
                </div>
                <div className="reading">
                  <dt>True peak</dt>
                  <dd>
                    <span className="reading-value">{formatLevel(results.truePeak, 2)}</span>{' '}
                    <span className="reading-unit">dBTP</span>
                  </dd>
                  <dd className={`reading-note${truePeakNote.isWarning ? ' is-warning' : ''}`}>
                    {truePeakNote.text}
                  </dd>
                </div>
                <div className="reading">
                  <dt>Loudness range</dt>
                  <dd>
                    <span className="reading-value">{formatLevel(results.loudnessRange, 2)}</span>{' '}
                    <span className="reading-unit">LU</span>
                  </dd>
                </div>
              </dl>

              <details className="file-details">
                <summary>File details</summary>
                <dl className="file-details-list">
                  {details.map((item) => (
                    <div key={item.label} className="file-detail">
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </>
          )}
        </div>

        <section className="targets" aria-labelledby="targets-title">
          <h2 className="section-title" id="targets-title">
            Delivery targets
          </h2>
          <table className="targets-table">
            <thead>
              <tr>
                <th scope="col">Platform</th>
                <th scope="col">Target</th>
                {measuredLoudness !== null && <th scope="col">Your file</th>}
              </tr>
            </thead>
            <tbody>
              {BROADCAST_TARGETS.map((target) => (
                <tr key={target.platform}>
                  <th scope="row">{target.platform}</th>
                  <td className="nowrap">
                    {formatLevel(target.value, 0)} {target.unit}
                  </td>
                  {measuredLoudness !== null && (
                    <td>
                      {target.dialogueGated
                        ? 'Not comparable, measured on dialogue only'
                        : describeOffset(measuredLoudness, target.value)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
