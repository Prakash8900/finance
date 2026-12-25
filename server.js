const path = require('path');
const express = require('express');

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;

// Serve static assets directory
app.use('/assets', express.static(path.join(ROOT_DIR, 'assets')));

// Serve allowed root static files explicitly so server/config metadata files are not exposed
const ROOT_FILES = ['index.html', 'config.js', 'manifest.json', 'sw.js'];
for (const file of ROOT_FILES) {
  app.get('/' + file, (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, file));
  });
}

// SPA fallback for client navigation
app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(path.join(ROOT_DIR, 'index.html'));
  }
  return res.status(404).end();
});

app.listen(PORT, HOST, () => {
  console.log(`Fibbl Smart Cash Book running at http://${HOST}:${PORT}`);
});
