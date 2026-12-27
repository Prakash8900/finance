const path = require('path');
const express = require('express');

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0'
};

// Always revalidate service worker, HTML shell, manifest, and version metadata
// so installed mobile PWAs immediately detect new updates without reinstall.
const ROOT_NO_CACHE_FILES = ['index.html', 'config.js', 'manifest.json', 'sw.js', 'version.json', 'privacy-policy.html'];
for (const file of ROOT_NO_CACHE_FILES) {
  app.get('/' + file, (_req, res) => {
    res.set(NO_CACHE_HEADERS);
    res.sendFile(path.join(ROOT_DIR, file));
  });
}

// Digital Asset Links for Google Play Store Trusted Web Activity (TWA)
app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.set(NO_CACHE_HEADERS);
  res.type('application/json');
  res.sendFile(path.join(ROOT_DIR, '.well-known', 'assetlinks.json'), { dotfiles: 'allow' });
});

// Serve static assets directory with must-revalidate
app.use('/assets', express.static(path.join(ROOT_DIR, 'assets'), {
  etag: true,
  maxAge: 0,
  setHeaders: (res) => {
    res.set('Cache-Control', 'no-cache, must-revalidate');
  }
}));

// SPA fallback for client navigation
app.use((req, res) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && !path.extname(req.path)) {
    res.set(NO_CACHE_HEADERS);
    return res.sendFile(path.join(ROOT_DIR, 'index.html'));
  }
  return res.status(404).end();
});

app.listen(PORT, HOST, () => {
  console.log(`Fibbl Smart Cash Book running at http://${HOST}:${PORT}`);
});
