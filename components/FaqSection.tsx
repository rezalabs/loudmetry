'use client';

import { useState, useCallback } from 'react';

interface FaqItemData {
  id: string;
  question: string;
  answer: React.ReactNode;
}

const FAQ_GROUPS: { label: string; items: FaqItemData[] }[] = [
  {
    label: 'Understanding LUFS',
    items: [
      {
        id: 'q01',
        question: 'What is LUFS?',
        answer: (
          <>
            <p>
              LUFS (Loudness Units relative to Full Scale) is a standardized measurement of
              perceived audio loudness. Unlike peak measurements that only show the highest
              amplitude, LUFS accounts for how humans actually perceive loudness across different
              frequencies.
            </p>
            <p>
              LUFS is based on the <span className="nowrap">ITU-R BS.1770-5</span> standard and is
              used by broadcasters, streaming platforms, and audio professionals worldwide to ensure
              consistent loudness levels across different content.
            </p>
          </>
        ),
      },
      {
        id: 'q02',
        question: 'What is integrated LUFS?',
        answer: (
          <>
            <p>
              Integrated LUFS measures the average loudness of your entire audio file from start to
              finish. This is the most commonly used measurement for loudness normalization on
              streaming platforms.
            </p>
            <p>
              For example, if your track measures -10 LUFS and Spotify&apos;s target is -14 LUFS,
              your track will be turned down by 4 dB when played on Spotify.
            </p>
          </>
        ),
      },
      {
        id: 'q03',
        question: 'What is true peak?',
        answer: (
          <>
            <p>
              True peak (measured in dBTP) represents the maximum absolute amplitude of your audio
              signal, including inter-sample peaks that occur between sample points during
              digital-to-analog conversion.
            </p>
            <p>
              Spotify recommends keeping true peak at or below -1 dBTP, and below -2 dBTP for
              masters louder than -14 LUFS, to avoid distortion when audio is encoded to lossy
              formats. Netflix requires true peak at or below -2 dBTP. Our meter uses 4x
              oversampling to accurately detect these peaks.
            </p>
          </>
        ),
      },
      {
        id: 'q04',
        question: 'What is loudness range (LRA)?',
        answer: (
          <>
            <p>
              Loudness range (LRA) measures the dynamic variation in your audio, expressed in LU
              (Loudness Units). It represents the difference between the loudest and quietest parts
              of your content, excluding silence and very brief peaks.
            </p>
            <p>
              <strong>Standard Used: EBU Tech 3342</strong>
            </p>
            <p>This meter implements the precise EBU Tech 3342 specification for LRA:</p>
            <ul>
              <li>
                <strong>Calculation:</strong> Based on Short-term Loudness (3-second sliding window)
              </li>
              <li>
                <strong>Gating:</strong> Uses an absolute threshold of -70 LUFS and a relative
                threshold of -20 LU to ignore silence and background noise
              </li>
              <li>
                <strong>Statistical Filtering:</strong> The final range is the difference between
                the 95th percentile (loud peaks) and the 10th percentile (background level)
              </li>
            </ul>
          </>
        ),
      },
    ],
  },
  {
    label: 'Loudness standards',
    items: [
      {
        id: 'q05',
        question: 'What are the streaming targets?',
        answer: (
          <>
            <p>Different platforms have different targets:</p>
            <ul>
              <li>
                <strong>Spotify:</strong> -14 LUFS
              </li>
              <li>
                <strong>Apple Music:</strong> -16 LUFS
              </li>
              <li>
                <strong>YouTube:</strong> -14 LUFS
              </li>
              <li>
                <strong>Amazon Music:</strong> -14 LUFS
              </li>
              <li>
                <strong>Tidal:</strong> -14 LUFS
              </li>
            </ul>
            <p>
              Spotify documents its target publicly. The other figures are the values commonly
              measured and reported by mastering engineers.
            </p>
            <p>A common target for streaming is -14 LUFS with true peak at or below -1 dBTP.</p>
          </>
        ),
      },
      {
        id: 'q06',
        question: 'What are the broadcast standards?',
        answer: (
          <>
            <p>Broadcasting standards are stricter:</p>
            <ul>
              <li>
                <strong>EBU R128 (Europe):</strong> -23 LUFS
              </li>
              <li>
                <strong>ATSC A/85 (USA):</strong> -24 LKFS
              </li>
              <li>
                <strong>Netflix:</strong> -27 LKFS ±2 LU, measured on dialogue only, with true peak
                at or below -2 dBTP
              </li>
            </ul>
            <p>
              Netflix&apos;s figure is dialogue-gated. Loudmetry measures the whole program, so its
              integrated reading isn&apos;t directly comparable with the Netflix target.
            </p>
          </>
        ),
      },
      {
        id: 'q07',
        question: 'What if my audio is too loud?',
        answer: (
          <p>
            Streaming services that normalize playback will turn it down to their target, so the
            extra loudness gains nothing. The heavy limiting used to reach it can still cost dynamic
            range and add distortion.
          </p>
        ),
      },
      {
        id: 'q08',
        question: 'What if my audio is too quiet?',
        answer: (
          <p>
            It depends on the platform. Spotify turns quiet tracks up only as far as their peaks
            allow, leaving 1 dB of headroom. YouTube is widely reported not to turn quiet videos up
            at all. Either way, a quiet master can play back quieter than the tracks around it.
          </p>
        ),
      },
    ],
  },
  {
    label: 'Technical details',
    items: [
      {
        id: 'q09',
        question: 'How accurate is this meter?',
        answer: (
          <p>
            This meter implements the <span className="nowrap">ITU-R BS.1770-5</span> loudness and
            true-peak algorithms, including K-weighted filtering, mean square calculation with
            gating, and 4x oversampling for true peak detection. Its integrated readings match the
            EBU Tech 3341 reference tone cases 1, 2, 3, and 5 within the ±0.1 LU tolerance that
            standard sets.
          </p>
        ),
      },
      {
        id: 'q10',
        question: 'Is my audio kept private?',
        answer: (
          <p>
            No audio data is uploaded. All processing happens entirely in your browser using the Web
            Audio API. This application works completely offline once loaded.
          </p>
        ),
      },
      {
        id: 'q11',
        question: 'Which formats are supported?',
        answer: (
          <p>
            Supports WAV, MP3, FLAC, OGG, M4A, AAC, and AIFF. For the most accurate measurements,
            use uncompressed formats like WAV or lossless formats like FLAC.
          </p>
        ),
      },
      {
        id: 'q12',
        question: 'Is it suitable for professional use?',
        answer: (
          <p>
            It implements the <span className="nowrap">ITU-R BS.1770-5</span> loudness and true-peak
            algorithms and matches the tested EBU Tech 3341 reference tone cases within ±0.1 LU, so
            its readings can guide mixing and mastering decisions. For delivery sign-off, verify
            final masters with the tools your distributor requires.
          </p>
        ),
      },
      {
        id: 'q13',
        question: 'Why does it run in the browser?',
        answer: (
          <p>
            Modern browsers provide powerful audio processing via Web Audio API. Benefits include no
            installation, cross-platform compatibility, and complete privacy.
          </p>
        ),
      },
      {
        id: 'q14',
        question: 'Does bit depth matter?',
        answer: (
          <p>
            Bit depth determines the resolution of amplitude. 16-bit is CD quality, 24-bit is the
            professional standard for production, and 32-bit float provides maximum headroom for
            processing.
          </p>
        ),
      },
    ],
  },
  {
    label: 'Troubleshooting',
    items: [
      {
        id: 'q15',
        question: 'How long does analysis take?',
        answer: (
          <p>
            Time depends on file length, sample rate, channels, and device performance. A 3-minute
            stereo file should analyze in a few seconds on modern hardware.
          </p>
        ),
      },
      {
        id: 'q16',
        question: 'What should I check when a file fails to load?',
        answer: (
          <p>
            Check if the format is supported, if the file is corrupted, or if it&apos;s too large
            (&gt;200MB). Try using Chrome or Edge for the best codec support.
          </p>
        ),
      },
      {
        id: 'q17',
        question: 'Can I install it as an app?',
        answer: (
          <p>
            Yes. On Desktop, click the install icon in the address bar. On Mobile, use &ldquo;Add to
            Home Screen&rdquo;. It will work completely offline once installed.
          </p>
        ),
      },
    ],
  },
];

interface FaqItemProps extends FaqItemData {
  isOpen: boolean;
  onToggle: (id: string) => void;
}

function FaqItem({ id, question, answer, isOpen, onToggle }: FaqItemProps) {
  const handleClick = useCallback(() => onToggle(id), [id, onToggle]);
  const triggerId = `${id}-trigger`;
  const panelId = `${id}-panel`;

  return (
    <div className={`faq-item${isOpen ? ' open' : ''}`}>
      <h3 className="faq-heading">
        <button
          className="faq-trigger"
          id={triggerId}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={handleClick}
        >
          <span>{question}</span>
          <svg className="faq-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8 H13" />
            <path className="faq-icon-vertical" d="M8 3 V13" />
          </svg>
        </button>
      </h3>
      <div
        className="faq-content"
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        inert={!isOpen}
      >
        <div className="faq-content-inner">{answer}</div>
      </div>
    </div>
  );
}

export function FaqSection() {
  const [openId, setOpenId] = useState<string | null>(null);

  // Toggle: open clicked item; close if already open
  const handleToggle = useCallback((id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  }, []);

  return (
    <article className="container document">
      <h1 className="page-title">Field guide to loudness</h1>
      <p className="page-lead">
        What LUFS, true peak, and loudness range measure, and the targets streaming services and
        broadcasters use.
      </p>
      <div>
        {FAQ_GROUPS.map((group) => (
          <section key={group.label} className="faq-group">
            <h2>{group.label}</h2>
            {group.items.map((item) => (
              <FaqItem
                key={item.id}
                {...item}
                isOpen={openId === item.id}
                onToggle={handleToggle}
              />
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}
