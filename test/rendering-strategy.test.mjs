import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'out');
// The export is built for the GitHub Pages project path, so the tests expect the
// prefix the app writes into its metadata, manifest, and cache keys.
const BASE_PATH = '/loudmetry';
const SITE_URL = `https://rezalabs.github.io${BASE_PATH}`;
const SOCIAL_IMAGE = `${SITE_URL}/images/social-preview.png`;
const SCRIPT_DIR = `https://rezalabs.github.io${BASE_PATH}`;

function readOutput(file) {
  const path = join(outDir, file);
  assert.ok(
    existsSync(path),
    `${path} is missing. Build the static export first: NEXT_PUBLIC_STATIC_EXPORT=true npm run build`,
  );
  return readFileSync(path, 'utf8');
}

function firstMatch(html, pattern) {
  const match = html.match(pattern);
  return match ? match[1] : null;
}

test('the manifest references icons and screenshots that exist in the export', () => {
  const manifest = JSON.parse(readOutput('manifest.json'));
  assert.ok(manifest.id, 'the manifest must declare a stable id');
  assert.equal(manifest.id, `${BASE_PATH}/`, 'the manifest id must name the site path');
  assert.equal(manifest.scope, `${BASE_PATH}/`, 'the manifest scope must cover the site path');
  assert.equal(manifest.start_url, `${BASE_PATH}/`, 'start_url must launch the site path');
  assert.ok(manifest.start_url.startsWith(manifest.scope), 'start_url must stay inside scope');
  assert.ok(
    manifest.icons.some((icon) => icon.sizes === '192x192'),
    'a 192x192 icon is required for installability',
  );
  assert.ok(
    manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'),
    'a 512x512 icon is required for installability',
  );
  assert.ok(
    manifest.icons.some((icon) => icon.purpose === 'maskable'),
    'a maskable icon is required for adaptive launchers',
  );

  for (const asset of [...manifest.icons, ...manifest.screenshots]) {
    assert.ok(
      asset.src.startsWith(`${BASE_PATH}/`),
      `${asset.src} must be served under ${BASE_PATH}`,
    );
    assert.ok(
      existsSync(join(outDir, asset.src.slice(BASE_PATH.length))),
      `${asset.src} is referenced by the manifest but missing from the export`,
    );
  }
});

test('every public route declares its own canonical URL', () => {
  const routes = [
    ['index.html', `${SITE_URL}/`],
    ['faq.html', `${SITE_URL}/faq`],
    ['privacy.html', `${SITE_URL}/privacy`],
  ];

  for (const [file, expected] of routes) {
    const html = readOutput(file);
    assert.equal(
      firstMatch(html, /<link rel="canonical" href="([^"]+)"/),
      expected,
      `${file} canonical`,
    );
  }
});

test('every public route owns its Open Graph URL, title, and shared image', () => {
  const routes = [
    ['index.html', `${SITE_URL}/`, 'Loudmetry | Precision Audio Loudness Meter'],
    ['faq.html', `${SITE_URL}/faq`, 'Field Guide to Loudness | Loudmetry'],
    ['privacy.html', `${SITE_URL}/privacy`, 'Privacy Policy | Loudmetry'],
  ];

  for (const [file, url, title] of routes) {
    const html = readOutput(file);
    assert.equal(
      firstMatch(html, /<meta property="og:url" content="([^"]+)"/),
      url,
      `${file} og:url`,
    );
    assert.equal(
      firstMatch(html, /<meta property="og:title" content="([^"]+)"/),
      title,
      `${file} og:title`,
    );
    assert.equal(
      firstMatch(html, /<meta property="og:image" content="([^"]+)"/),
      SOCIAL_IMAGE,
      `${file} og:image`,
    );
    assert.equal(
      firstMatch(html, /<meta name="twitter:image" content="([^"]+)"/),
      SOCIAL_IMAGE,
      `${file} twitter:image`,
    );
  }
});

test('the 404 document is noindex and carries no canonical', () => {
  const html = readOutput('404.html');
  const robots = [...html.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(robots, ['noindex']);
  assert.equal(/<link rel="canonical"/.test(html), false);
});

test('the service worker registers immediately when load already fired', () => {
  const source = readFileSync(join(root, 'components', 'ServiceWorkerRegistration.tsx'), 'utf8');
  assert.match(
    source,
    /document\.readyState === 'complete'/,
    'registration must not depend on a load event that may already have fired',
  );
});

test('the exported service worker precaches the build assets it needs offline', () => {
  const source = readOutput('service-worker.js');

  const version = firstMatch(source, /const CACHE_VERSION = '([^']*)';/);
  assert.ok(
    version && version !== 'dev',
    'the export must carry the build id as its cache version',
  );

  const list = source.match(/const PRECACHE_ASSETS = (\[[^\]]*\]);/);
  assert.ok(list, 'the export must carry a filled precache list');

  const assets = JSON.parse(list[1]);
  assert.ok(assets.length > 0, 'the precache must list the exported bundle files');

  for (const asset of assets) {
    assert.ok(asset.startsWith('/_next/static/'), `${asset} must be a bundle file`);
    assert.ok(existsSync(join(outDir, asset)), `${asset} is precached but missing from the export`);
  }
});

class FakeResponse {
  constructor(body, init = {}) {
    this._body = body ?? '';
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? '';
    this.headers = init.headers ?? {};
    this.type = 'basic';
    this.url = init.url ?? '';
  }

  async text() {
    return this._body;
  }

  clone() {
    return new FakeResponse(this._body, {
      status: this.status,
      statusText: this.statusText,
      headers: this.headers,
      url: this.url,
    });
  }

  static error() {
    const response = new FakeResponse('', { status: 0 });
    response.type = 'error';
    return response;
  }
}

function createCache(store) {
  return {
    addAll: async (urls) => {
      for (const url of urls) {
        const key = new URL(url, SITE_URL).pathname;
        if (store.has(key)) throw new TypeError(`duplicate entry: ${key}`);
        store.set(key, new FakeResponse(`cached ${key}`));
      }
    },
    put: async (request, response) => {
      const key = typeof request === 'string' ? request : request.url;
      store.set(new URL(key, SITE_URL).pathname, response);
    },
    keys: async () => [...store.keys()].map((path) => ({ url: new URL(path, SITE_URL).href })),
    delete: async (request) => {
      const key = typeof request === 'string' ? request : request.url;
      return store.delete(new URL(key, SITE_URL).pathname);
    },
    match: async (request) => {
      const key = typeof request === 'string' ? request : request.url;
      return store.get(new URL(key, SITE_URL).pathname);
    },
  };
}

function openServiceWorker(source, options = {}) {
  const store = new Map();
  const listeners = new Map();
  const cache = createCache(store);
  const caches = {
    open: async () => cache,
    match: (request) => cache.match(request),
    keys: async () => [],
    delete: async () => true,
  };

  const sandbox = {
    self: {
      addEventListener: (type, handler) => listeners.set(type, handler),
      skipWaiting: () => {},
      clients: { claim: async () => {} },
      location: { origin: SCRIPT_DIR, href: `${SCRIPT_DIR}/service-worker.js` },
    },
    caches,
    fetch:
      options.fetch ??
      (async () => {
        throw new TypeError('offline');
      }),
    Response: FakeResponse,
    URL,
    console,
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'service-worker.js' });
  return { listeners, store };
}

function runInstall(serviceWorker) {
  let pending;
  serviceWorker.listeners.get('install')({
    waitUntil: (promise) => {
      pending = promise;
    },
  });
  return pending;
}

function dispatchFetch(serviceWorker, path, mode = 'navigate') {
  let response;
  serviceWorker.listeners.get('fetch')({
    request: { method: 'GET', mode, url: new URL(path, SITE_URL).href },
    respondWith: (promise) => {
      response = promise;
    },
  });
  return response;
}

const serviceWorkerSource = readFileSync(join(root, 'public', 'service-worker.js'), 'utf8');

test('install caches the error document with a normalized 404 status', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource, {
    fetch: async () => new FakeResponse('<html>not found</html>', { status: 404 }),
  });

  await runInstall(serviceWorker);

  const notFound = serviceWorker.store.get(`${BASE_PATH}/404.html`);
  assert.ok(notFound, `expected ${BASE_PATH}/404.html in the precache`);
  assert.equal(notFound.status, 404);
  assert.equal(await notFound.text(), '<html>not found</html>');
  assert.ok(serviceWorker.store.has(`${BASE_PATH}/`), 'core assets must still precache');
});

test('install still succeeds when the error document cannot be fetched', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource, {
    fetch: async () => {
      throw new TypeError('offline');
    },
  });

  await runInstall(serviceWorker);

  assert.equal(serviceWorker.store.has(`${BASE_PATH}/404.html`), false);
  assert.ok(serviceWorker.store.has(`${BASE_PATH}/`), 'core assets must still precache');
});

test('offline navigation to a cached route returns that route', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource);
  const cached = new FakeResponse('<privacy>');
  serviceWorker.store.set(`${BASE_PATH}/privacy`, cached);

  assert.equal(await dispatchFetch(serviceWorker, `${BASE_PATH}/privacy`), cached);
});

test('offline navigation to an unknown route returns the cached error document', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource);
  const notFound = new FakeResponse('<html>not found</html>', { status: 404 });
  serviceWorker.store.set(`${BASE_PATH}/404.html`, notFound);

  assert.equal(await dispatchFetch(serviceWorker, `${BASE_PATH}/does-not-exist`), notFound);
});

test('offline navigation falls back to the shell when the error document is missing', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource);
  const shell = new FakeResponse('<home>');
  serviceWorker.store.set(`${BASE_PATH}/`, shell);

  assert.equal(await dispatchFetch(serviceWorker, `${BASE_PATH}/does-not-exist`), shell);
});

test('offline request with no cache entry returns an error response', async () => {
  const serviceWorker = openServiceWorker(serviceWorkerSource);
  const resolved = await dispatchFetch(serviceWorker, `${BASE_PATH}/missing.js`, 'cors');
  assert.equal(resolved.type, 'error');
});
