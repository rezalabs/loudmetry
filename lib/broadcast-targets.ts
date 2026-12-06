/** A published loudness target for a streaming platform or broadcast standard. */
export interface BroadcastTarget {
  platform: string;
  /** Target integrated loudness. LKFS and LUFS are the same scale. */
  value: number;
  unit: 'LUFS' | 'LKFS';
  /**
   * The target is measured on dialogue only, so a whole-program reading from
   * this meter cannot be compared with it directly.
   */
  dialogueGated?: boolean;
}

export const BROADCAST_TARGETS: readonly BroadcastTarget[] = [
  { platform: 'Spotify', value: -14, unit: 'LUFS' },
  { platform: 'YouTube', value: -14, unit: 'LUFS' },
  { platform: 'Amazon Music', value: -14, unit: 'LUFS' },
  { platform: 'Tidal', value: -14, unit: 'LUFS' },
  { platform: 'Apple Music', value: -16, unit: 'LUFS' },
  { platform: 'EBU R128', value: -23, unit: 'LUFS' },
  { platform: 'ATSC A/85', value: -24, unit: 'LKFS' },
  { platform: 'Netflix', value: -27, unit: 'LKFS', dialogueGated: true },
];

/** Every distinct target value, drawn as a reference line on the chart. */
export const TARGET_LINES: readonly number[] = [...new Set(BROADCAST_TARGETS.map((t) => t.value))];

/** A label in the chart margin, placed at `value` on the loudness scale. */
export interface TargetLabel {
  value: number;
  text: string;
  /** Used where the margin is too narrow for `text`. */
  shortText: string;
}

// EBU R128 (-23) and ATSC A/85 (-24) sit 1 LU apart, closer than a line of
// text, so they share one label centered between the two lines.
export const TARGET_LABELS: readonly TargetLabel[] = [
  { value: -14, text: '−14 Streaming', shortText: '−14' },
  { value: -16, text: '−16 Apple Music', shortText: '−16' },
  { value: -23.5, text: '−23 EBU, −24 ATSC', shortText: '−23/24' },
  { value: -27, text: '−27 Netflix dialogue', shortText: '−27' },
];
