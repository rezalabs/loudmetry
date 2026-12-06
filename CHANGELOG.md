# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-06

### Added

- Integrated loudness measurement following ITU-R BS.1770-5: two-stage K-weighting, 400 ms blocks at 100 ms steps, absolute gating at -70 LUFS, and relative gating at -10 LU.
- True peak measurement in dBTP with DC removal and the BS.1770-5 4x oversampling polyphase filter.
- Loudness range measurement following EBU Tech 3342 from gated 3 s short-term blocks.
- Short-term loudness series, one 3 s window per 100 ms step, returned with the analysis results.
- Graph paper chart that doubles as the drop zone, with a recorder pen that draws the short-term loudness series and marks every platform target line.
- Delivery targets for Spotify, Apple Music, YouTube, Amazon Music, Tidal, EBU R128, ATSC A/85, and Netflix, with the offset from each whole-program target and a dialogue-gated flag for Netflix.
- File support for WAV, MP3, FLAC, OGG, M4A, AAC, and AIFF (`.aif` and `.aiff`), up to 200 MB.
- Channel weighting for mono through 5.1 in ITU order, with LFE muted and surrounds at +1.5 dB; files with more than six channels are rejected with a clear message.
- Client-side analysis with the Web Audio API; no uploads, accounts, cookies, or analytics.
- Offline support through a service worker that precaches the build with a bounded runtime cache, and installable PWA metadata.
- Field Guide covering LUFS, true peak, loudness range, platform targets, accuracy, and troubleshooting.
- EBU Tech 3341 reference tone tests for cases 1, 2, 3, and 5 within ±0.1 LU, plus tests for channel limits, short-term series length, audio header parsing, static output metadata, and service worker offline behavior.
- CI workflow for lint, typecheck, build, and tests, a weekly advisory scan, and a GitHub Pages deployment workflow.

[1.0.0]: https://github.com/rezalabs/loudmetry/releases/tag/v1.0.0
