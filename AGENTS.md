# Loudmetry: AGENTS.md

Project-specific instructions for AI coding agents. The README covers the project for people.

## Commands

```bash
npm run dev           # Next.js dev server on http://localhost:3000/loudmetry
npm run build         # Server-mode production build
npm run build:static  # Static export to out/, then fill the service worker precache
npm start             # Serve a server-mode build
npm run typecheck     # next typegen && tsc --noEmit
npm run lint          # ESLint with eslint-config-next core-web-vitals
npm run lint:css      # stylelint on app/**/*.css
npm run format:check  # Prettier check
npm test              # node --test, after npm run build:static
```

- The site is served from `/loudmetry` on GitHub Pages, so `basePath` is set from `lib/site-paths.ts` and every route carries that prefix in dev too.
- `test/rendering-strategy.test.mjs` reads the static export, so run `npm run build:static` before `npm test`. The other test files run without it.

## Architecture

### Next.js App Router (`app/`)

- `layout.tsx`: Root layout, Overpass font, metadata, structured data, `ServiceWorkerRegistration`.
- `page.tsx`: Home route rendering `AnalyzerSection`.
- `faq/page.tsx`, `privacy/page.tsx`: Static pages with their own metadata.
- `not-found.tsx`: Custom 404.
- `globals.css`: All styles, no CSS modules or Tailwind. The visual language is a level recorder: ink on light graph paper with one red pen color (`--color-pen`), reserved for what the pen draws and readings that need attention.

### Components (`components/`)

- `AnalyzerSection.tsx`: File upload (drag and drop plus click), analysis progress, results, delivery targets. Dynamically imports `lib/audio-processor` and `lib/audio-parser` to keep browser-only APIs out of the server bundle.
- `LoudnessChart.tsx`: The graph paper chart and drop zone. Draws analysis progress as the pen moving along the bottom edge, then plots the short-term loudness series with platform target lines, the integrated line, and a hover readout. Honors `prefers-reduced-motion` through `useSyncExternalStore`.
- `Header.tsx`, `Footer.tsx`: Site chrome. Active navigation uses `usePathname()` and `aria-current="page"`.
- `FaqSection.tsx`, `PrivacySection.tsx`: Static document content; the FAQ is an accessible accordion.
- `ServiceWorkerRegistration.tsx`: Registers the service worker under the site path in production and unregisters every service worker in development.

### DSP core (`lib/`)

- `audio-processor.js`: `LUFSAnalyzer` implementing ITU-R BS.1770-5. Plain JavaScript for browser compatibility. `analyze(progressCallback)` returns `{ integratedLoudness, truePeak, loudnessRange, shortTermLoudness, sampleRate, channels }`, where `shortTermLoudness` holds one 3 s window value per 100 ms step.
- `audio-parser.js`: `parseAudioMetadata(arrayBuffer)` reads WAV, FLAC, and MP3 headers and returns `{ sampleRate }`, or `{ sampleRate: null }` when the header cannot be read. It parses no other metadata.
- `audio-context-stub.js`: `AudioBufferStub`, a test double for the AudioBuffer fields the analyzer reads.
- `broadcast-targets.ts`: Single source of the platform targets for the table and chart. Netflix is `dialogueGated`: its -27 LKFS is measured on dialogue only, so no offset from a whole-program reading is shown.
- `format.ts`: Display formatting for durations and levels (typographic minus sign).
- `site-metadata.ts`: Shared site origin and Open Graph/Twitter defaults.
- `site-paths.ts`: The `/loudmetry` prefix the build, the manifest, and the service worker use.

### PWA (`public/`)

- `manifest.json`: Name, scope, paper theme color, and icons.
- `service-worker.js`: Network-first caching with a bounded runtime cache, offline navigation fallback to `404.html` then the app shell. Its precache list and cache version are placeholders that `scripts/build-service-worker.mjs` fills from the export.
- `images/`: SVG icons and the PNG sizes installers require, plus the social preview image.

### Build scripts (`scripts/`)

- `build-service-worker.mjs`: Runs after the export. Lists `out/_next/static` files in the worker's precache and sets the cache version to the build id, so a deployment drops the previous build's caches.

## Key patterns

- **Dynamic imports**: Browser-only modules are imported inside the analysis handler in `AnalyzerSection.tsx`.
- **AudioContext reuse**: The app reuses one `AudioContext` and recreates it when the file's sample rate differs.
- **Progress reporting**: `LUFSAnalyzer.analyze()` reports progress through a callback; the UI maps it onto the pen position.
- **Deployment**: `.github/workflows/pages.yml` builds the static export and deploys it to GitHub Pages on every push to `main`, and the repository's Pages source is set to GitHub Actions. The site is a project site at `https://rezalabs.github.io/loudmetry/`, so the build keeps the `/loudmetry` base path from `lib/site-paths.ts`; the manifest, the page metadata, the sitemap, and the service worker depend on it.
- **File constraints**: 200 MB maximum. WAV, MP3, FLAC, OGG, M4A, AAC, AIFF (`.aif` and `.aiff`). The extension must be allowed, and a browser-reported MIME type must also be in the allowlist. Mono through 5.1 (at most 6 channels); larger channel counts are rejected after decode.

## Naming

- Files: kebab-case, except Next.js special files (`layout.tsx`, `page.tsx`, `not-found.tsx`).
- Components: PascalCase. Functions and variables: camelCase. CSS classes: kebab-case. Constants: UPPER_SNAKE_CASE.

## Validation

Run these after any change:

```bash
npm run typecheck
npm run lint
npm run lint:css
npm run format:check
npm run build:static
npm test
```

## Next.js version

This project uses Next.js 16, whose APIs and conventions differ from earlier versions. When unsure, read the version-matched documentation in `node_modules/next/dist/docs/`.
