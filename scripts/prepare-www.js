/**
 * Prepares the self-contained offline web bundle in ./www for Capacitor Android.
 * Only copies runtime files so the APK stays small and 100% offline-capable.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'www');

const ROOT_FILES = [
    'index.html',
    'config.js',
    'manifest.json',
    'privacy-policy.html',
    'version.json'
];

const COPY_DIRS = ['assets'];

function copyRecursive(src, dest) {
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
        fs.mkdirSync(dest, { recursive: true });
        for (const entry of fs.readdirSync(src)) {
            if (entry === '.gitkeep' || entry.endsWith('.csv') || entry === 'test-bank-statement.csv') continue;
            copyRecursive(path.join(src, entry), path.join(dest, entry));
        }
    } else {
        fs.copyFileSync(src, dest);
    }
}

function main() {
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(OUT_DIR, { recursive: true });

    for (const file of ROOT_FILES) {
        const src = path.join(ROOT, file);
        if (!fs.existsSync(src)) {
            throw new Error(`Missing required file: ${file}`);
        }
        fs.copyFileSync(src, path.join(OUT_DIR, file));
    }

    for (const dir of COPY_DIRS) {
        const src = path.join(ROOT, dir);
        if (!fs.existsSync(src)) {
            throw new Error(`Missing required directory: ${dir}`);
        }
        copyRecursive(src, path.join(OUT_DIR, dir));
    }

    console.log('Offline web bundle ready in ./www');
}

main();
