import type { Metadata } from 'next';

/**
 * Production origin. GitHub Pages serves the static export from this project
 * path, so relative URL metadata resolves against it.
 */
export const SITE_URL = 'https://rezalabs.github.io/loudmetry';

/** Social preview image shared by every route. */
export const SOCIAL_IMAGE = '/images/social-preview.png';

const SOCIAL_ALT = 'Loudmetry: a browser-based loudness meter for delivery targets';

/**
 * Open Graph fields common to every route. Next.js shallow-merges metadata, so
 * a page that defines `openGraph` replaces the parent object entirely and must
 * spread this base to keep the shared image and type.
 */
export const SHARED_OPEN_GRAPH: NonNullable<Metadata['openGraph']> = {
  type: 'website',
  siteName: 'Loudmetry',
  images: [{ url: SOCIAL_IMAGE, width: 1200, height: 630, alt: SOCIAL_ALT }],
};

/** Twitter card fields common to every route. Same replacement rule as above. */
export const SHARED_TWITTER: NonNullable<Metadata['twitter']> = {
  card: 'summary_large_image',
  images: [{ url: SOCIAL_IMAGE, alt: SOCIAL_ALT }],
};
