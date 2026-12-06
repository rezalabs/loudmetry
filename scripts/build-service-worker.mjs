/**
 * Fills the exported service worker with the build's assets.
 *
 * The app is installed as a PWA and promises to work offline after the first
 * visit. A browser loads the page's scripts before the service worker takes
 * control, so a worker that only cached what it saw at runtime left the app
 * without its JavaScript on the next offline load. This step lists the hashed
 * files of the export in the worker's precache, and versions the caches by
 * build id so a deployment drops the previous build's caches.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_VERSION_PLACEHOLDER = "const CACHE_VERSION = 'dev';";
const PRECACHE_PLACEHOLDER = 'const PRECACHE_ASSETS = [];';
const STATIC_PREFIX = '/_next/static/';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = join(root, 'out');
const workerPath = join(outDir, 'service-worker.js');

/** Site-root URLs of every file under `_next/static`, in a stable order. */
async function listStaticAssets(directory, prefix) {
  const entries = await readdir(directory, { withFileTypes: true });
  const assets = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? listStaticAssets(join(directory, entry.name), `${prefix}${entry.name}/`)
        : `${STATIC_PREFIX}${prefix}${entry.name}`,
    ),
  );
  return assets.flat();
}

const assets = (await listStaticAssets(join(outDir, '_next', 'static'), '')).sort();
const buildId = (await readFile(join(root, '.next', 'BUILD_ID'), 'utf8')).trim();
const source = await readFile(workerPath, 'utf8');

for (const placeholder of [CACHE_VERSION_PLACEHOLDER, PRECACHE_PLACEHOLDER]) {
  if (!source.includes(placeholder)) {
    throw new Error(`out/service-worker.js is missing the placeholder: ${placeholder}`);
  }
}

const output = source
  .replace(CACHE_VERSION_PLACEHOLDER, `const CACHE_VERSION = '${buildId}';`)
  .replace(PRECACHE_PLACEHOLDER, `const PRECACHE_ASSETS = ${JSON.stringify(assets)};`);

await writeFile(workerPath, output);
console.log(`service worker: ${assets.length} assets precached for build ${buildId}`);
