# Loudmetry

[![CI](https://github.com/rezalabs/loudmetry/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/rezalabs/loudmetry/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A browser-based loudness meter for audio delivery. Loudmetry measures integrated loudness, true peak, and loudness range using the algorithms in ITU-R BS.1770-5, and compares the result with the targets streaming services and broadcasters publish.

**Try it: <https://rezalabs.github.io/loudmetry/>**

Every measurement runs on your device with the Web Audio API. Files are never uploaded, the app works offline after the first visit, and it installs as a Progressive Web App on desktop and mobile.

![Loudmetry measuring an audio file: readings above a graph paper chart of short-term loudness with platform target lines](public/images/screenshot-wide.png)

## What it measures

| Reading             | Unit | Basis                                                               |
| ------------------- | ---- | ------------------------------------------------------------------- |
| Integrated loudness | LUFS | ITU-R BS.1770-5 K-weighting and gated integration                   |
| True peak           | dBTP | ITU-R BS.1770-5 4x oversampling polyphase filter                    |
| Loudness range      | LU   | EBU Tech 3342, 10th to 95th percentile of gated short-term loudness |

Results also include a graph of short-term loudness over the length of the file, the offset from each delivery target, and file details. Integrated readings are tested against the EBU Tech 3341 reference tone cases 1, 2, 3, and 5 within ±0.1 LU.

## Features

- **ITU-R BS.1770-5 measurement:** two-stage K-weighting, 400 ms blocks at 100 ms steps, absolute gating at -70 LUFS, and relative gating at -10 LU.
- **True peak:** 4x oversampling with the BS.1770-5 polyphase FIR filter, reported in dBTP.
- **Loudness range:** EBU Tech 3342 short-term measurement with absolute and relative gating.
- **Delivery targets:** Spotify, Apple Music, YouTube, Amazon Music, Tidal, EBU R128, ATSC A/85, and Netflix, each shown as a line on the chart and as an offset in the targets table.
- **Formats:** WAV, MP3, FLAC, OGG, M4A, AAC, and AIFF (`.aif` and `.aiff`), decoded by the browser.
- **Channels:** mono through 5.1, with the BS.1770-5 channel weights (LFE muted, surrounds at +1.5 dB). Files with more than six channels are rejected.
- **Private by design:** analysis is local; there is no server, account, cookie, or analytics.
- **Offline and installable:** the service worker caches the app and its scripts on the first visit, and the manifest enables installation.

## Quick start

### Requirements

- Node.js 22 or later
- npm

### Install and run

```bash
git clone https://github.com/rezalabs/loudmetry.git
cd loudmetry
npm install
npm run dev
```

Open <http://localhost:3000/loudmetry/>. The development server uses the same path prefix as the deployed site.

### Build the static site

```bash
npm run build:static
```

The export is written to `out/`. The same command fills the service worker's precache with the hashed bundle files, so the built worker can serve the app offline.

The build is configured for `/loudmetry`, the path GitHub Pages serves the project from, so a local preview has to place the export at that path:

```bash
mkdir -p .preview/loudmetry && cp -a out/. .preview/loudmetry/
npx serve .preview
```

Open <http://localhost:3000/loudmetry/>. Keep the trailing slash: the service worker's scope is the site path, so a preview opened at `/loudmetry` without it does not run offline.

`npm run build` instead produces a server-mode build for `npm start`.

### Test

```bash
npm run build:static
npm test
```

The static export is required because `test/rendering-strategy.test.mjs` checks the generated HTML, manifest, service worker, and its precache list. The DSP and parser tests run without it. To run only those:

```bash
node --test test/ebu-conformance.test.mjs test/short-term-series.test.mjs test/channel-limit.test.mjs test/audio-parser.test.mjs
```

## Usage

1. Drop an audio file on the chart, or choose one with the file button.
2. Wait while the pen traces the file's short-term loudness.
3. Read integrated loudness, true peak, and loudness range. Hover over the chart to inspect any point in time.
4. Compare the result with the delivery targets table. Netflix's -27 LKFS target is dialogue-gated, so the table reports that it is not comparable rather than showing an offset.
5. Use **Copy results** for a plain-text report.

Limits: files up to 200 MB, mono through 5.1. Analysis time depends on file length, sample rate, channel count, and device performance.

## Delivery targets

| Platform     | Target   | Notes                                                       |
| ------------ | -------- | ----------------------------------------------------------- |
| Spotify      | -14 LUFS | Recommends true peak at or below -1 dBTP                    |
| YouTube      | -14 LUFS | Normalizes playback loudness                                |
| Amazon Music | -14 LUFS | Commonly reported target                                    |
| Tidal        | -14 LUFS | Commonly reported target                                    |
| Apple Music  | -16 LUFS | Commonly reported target                                    |
| EBU R128     | -23 LUFS | European broadcast                                          |
| ATSC A/85    | -24 LKFS | US broadcast                                                |
| Netflix      | -27 LKFS | Dialogue-gated; not comparable with a whole-program reading |

Streaming targets change, and several are not published by the platform. The Field Guide in the app explains what each figure applies to.

## Accuracy and conformance

The integrated loudness implementation is checked against the EBU Tech 3341 reference tone cases 1, 2, 3, and 5 in [`test/ebu-conformance.test.mjs`](test/ebu-conformance.test.mjs), with a ±0.1 LU tolerance. Those tests cover a steady -23 dBFS tone, a steady -33 dBFS tone, a loud tone surrounded by gated quiet sections, and the -26/-20/-26 dBFS sequence.

The true-peak and loudness-range implementations follow the published algorithms but have no conformance suite in this repository. The meter is a measurement aid; for delivery sign-off, verify final masters with the tools your distributor requires.

## Development

### Commands

| Command                | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `npm run dev`          | Development server on port 3000 under `/loudmetry`             |
| `npm run build`        | Server-mode production build                                   |
| `npm run build:static` | Static export to `out/`, then fill the service worker precache |
| `npm start`            | Serve a server-mode build                                      |
| `npm run typecheck`    | Generate route types and run `tsc --noEmit`                    |
| `npm run lint`         | ESLint with the Next.js core-web-vitals rules                  |
| `npm run lint:css`     | Stylelint on `app/**/*.css`                                    |
| `npm run format`       | Format with Prettier                                           |
| `npm run format:check` | Check formatting with Prettier                                 |
| `npm test`             | Run the Node test suite                                        |

### Project structure

```text
loudmetry/
├── app/                        # Next.js App Router
│   ├── layout.tsx              # Root layout, metadata, structured data
│   ├── page.tsx                # Home route
│   ├── faq/page.tsx            # Field Guide
│   ├── privacy/page.tsx        # Privacy policy
│   ├── not-found.tsx           # 404 page
│   └── globals.css             # All styles and design tokens
├── components/
│   ├── AnalyzerSection.tsx     # Upload, analysis, results, targets table
│   ├── LoudnessChart.tsx       # Graph paper chart, pen, drop zone
│   ├── Header.tsx              # Navigation
│   ├── Footer.tsx              # Footer links
│   ├── FaqSection.tsx          # Accordion Field Guide
│   ├── PrivacySection.tsx      # Privacy policy content
│   └── ServiceWorkerRegistration.tsx
├── lib/
│   ├── audio-processor.js      # LUFSAnalyzer: BS.1770-5 loudness, true peak, LRA
│   ├── audio-parser.js         # Sample rate from WAV, FLAC, and MP3 headers
│   ├── audio-context-stub.js   # AudioBuffer test double
│   ├── broadcast-targets.ts    # Platform targets and chart lines
│   ├── format.ts               # Duration and level formatting
│   ├── site-metadata.ts        # Shared site origin and social preview
│   └── site-paths.ts           # Path the site is served from
├── public/                     # Manifest, service worker, icons, social preview, robots, sitemap
├── scripts/
│   └── build-service-worker.mjs # Precache list and cache version for the export
├── test/                       # node:test suites
├── .github/workflows/          # CI, weekly advisory scan, Pages deployment
└── eslint.config.mjs           # ESLint configuration
```

### DSP core

`LUFSAnalyzer` lives in [`lib/audio-processor.js`](lib/audio-processor.js). It is an internal module of the app, not a published package API, but it has no framework dependencies and can be used from a browser page or a test:

```javascript
import { LUFSAnalyzer } from './lib/audio-processor.js';

const audioContext = new AudioContext();
const arrayBuffer = await file.arrayBuffer();
const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

const analyzer = new LUFSAnalyzer(audioBuffer);
const results = await analyzer.analyze((progress, stage) => {
  console.log(`${stage}: ${progress}%`);
});

console.log(results.integratedLoudness, results.truePeak, results.loudnessRange);
```

`analyze(progressCallback)` returns:

```javascript
{
  integratedLoudness: number,   // LUFS, -Infinity when fully gated
  truePeak: number,             // dBTP, -Infinity for digital silence
  loudnessRange: number,        // LU
  shortTermLoudness: number[],  // one 3 s window per 100 ms step
  sampleRate: number,           // Hz
  channels: number              // channel count
}
```

`parseAudioMetadata(arrayBuffer)` in [`lib/audio-parser.js`](lib/audio-parser.js) reads the WAV, FLAC, or MP3 header for the sample rate:

```javascript
import { parseAudioMetadata } from './lib/audio-parser.js';

const { sampleRate } = await parseAudioMetadata(arrayBuffer);
```

### Implementation notes

- **K-weighting:** a 38.14 Hz high-pass (Q 0.5003) followed by a 1681.97 Hz high shelf (Q 0.7071), both generated from the BS.1770-5 coefficients for the file's sample rate.
- **Gating:** 400 ms blocks every 100 ms; the absolute gate is -70 LUFS, the relative gate is 10 LU below the absolute-gated mean.
- **Channel weights:** 1.0 for L, R, and C; 0 for LFE; 1.4125 (+1.5 dB) for Ls and Rs, applied in ITU order.
- **True peak:** the BS.1770-5 four-phase, 12-tap polyphase filter with DC removal, processed in chunks so long files keep the interface responsive.
- **Loudness range:** 3 s short-term blocks, absolute and -20 LU relative gating, and the EBU Tech 3342 nearest-rank percentiles.

### Browser support

The build targets Chrome 111+, Edge 111+, Firefox 111+, and Safari 16.4+, the browser baseline of Next.js 16. The app requires the Web Audio API, `AudioContext.decodeAudioData`, the Service Worker and Cache APIs, and the File API.

### Performance

Peak memory grows with file length, sample rate, and channel count: the decoded audio, a K-weighted copy of every channel, and a DC-free copy used for true peak are all held while a file is measured. A 3-minute stereo 48 kHz file peaks near 300 MB of JavaScript heap in Chrome and analyzes in a few seconds on a current desktop, and the buffers are released when the analysis ends.

## Privacy

Loudmetry has no backend. Audio files are read into memory, decoded, and measured in the browser; they are not uploaded, stored, or sent anywhere. The app sets no cookies and includes no analytics or third-party scripts. GitHub Pages serves the static files and keeps its own request logs, which the app neither collects nor receives. The policy is rendered by [`app/privacy/page.tsx`](app/privacy/page.tsx).

## Deployment

The site is a static export served by GitHub Pages as a project site at <https://rezalabs.github.io/loudmetry/>. GitHub publishes a project site under the repository name, so the build runs with that base path from [`lib/site-paths.ts`](lib/site-paths.ts), and the manifest, the page metadata, the sitemap, and the service worker all address the site there.

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) builds the export and deploys it on every push to `main`, with GitHub Actions as the Pages source. CI runs lint, typecheck, both builds, and the tests on every push and pull request, and a weekly workflow repeats the advisory scan.

`NEXT_PUBLIC_STATIC_EXPORT` controls the export:

| Variable                    | Description                                             | Default |
| --------------------------- | ------------------------------------------------------- | ------- |
| `NEXT_PUBLIC_STATIC_EXPORT` | Set to `true` to emit `out/` instead of a server build. | unset   |

To host the site yourself, build with `npm run build:static` and serve `out/` at `/loudmetry/` over HTTPS. Serving it from a different path means changing the prefix in `lib/site-paths.ts`, `lib/site-metadata.ts`, `public/manifest.json`, `public/robots.txt`, `public/sitemap.xml`, and `test/rendering-strategy.test.mjs`; the service worker takes the path from wherever it is served. GitHub Pages cannot set response headers, so the site ships without CSP, COOP, or COEP headers.

## Credits

The interface uses the [Overpass](https://github.com/RedHatOfficial/Overpass) typeface by the Overpass Project Authors, licensed under the SIL Open Font License 1.1. The license text ships with the site at [`public/fonts/Overpass-OFL.txt`](public/fonts/Overpass-OFL.txt).

This is an independent implementation of published measurement algorithms. It is not affiliated with or endorsed by the ITU or the EBU.

## References

- [ITU-R BS.1770-5](https://www.itu.int/rec/R-REC-BS.1770): Algorithms to measure audio programme loudness and true-peak audio level
- [EBU R128](https://tech.ebu.ch/loudness): Loudness normalisation and permitted maximum level of audio signals
- [EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341.pdf): Loudness metering, EBU mode
- [EBU Tech 3342](https://tech.ebu.ch/docs/tech/tech3342.pdf): Loudness range
- [Web Audio API](https://www.w3.org/TR/webaudio/): W3C specification
- [Progressive Web Apps](https://web.dev/progressive-web-apps/): web.dev guide

## Contributing

RezaLabs does not accept outside contributions to this project. Pull requests, issues, and discussions are turned off.

Report security vulnerabilities privately as described in [`SECURITY.md`](./SECURITY.md).

## Development Process

This project is built by RezaLabs with heavy assistance from large language models. Architecture, implementation, tests, and documentation are drafted through iterative prompting, and RezaLabs reviews every change before it lands.

- RezaLabs reviews and approves every commit and every release. AI proposes changes, and RezaLabs accepts, rejects, or rewrites them.
- RezaLabs owns every result. A defect is a failure of review, and RezaLabs fixes it as its own.
- The goal is deliberate: to show what AI-assisted engineering produces when it is held to strict standards of correctness, testing, and documentation.

## Support

If this project saves you time, you can support its continued development on [Ko-fi](https://ko-fi.com/rezalabs).

## License

MIT License: see [`LICENSE`](./LICENSE).

Copyright (c) 2026 RezaLabs
