import type { NextConfig } from 'next';
import { BASE_PATH } from './lib/site-paths';

// GitHub Pages serves static files only, and a project site lives under the
// repository name, so the app is built for that sub-path.
const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // The project keeps its own agent instructions; do not rewrite AGENTS.md on `next dev`.
  agentRules: false,
  images: {
    // A static export has no image optimizer, so every image is served as written.
    unoptimized: true,
  },
};

if (process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true') {
  nextConfig.output = 'export';
}

export default nextConfig;
