/**
 * Fibbl – Service Worker
 * Offline caching + real mobile notifications + user-triggered update banner.
 */

const CACHE_NAME = 'fibbl-cache-v6';

const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './config.js',
    './manifest.json',
    './assets/css/style.css',
    './assets/js/db.js',
    './assets/js/repository.js',
    './assets/js/notifications.js',
    './assets/js/transactions.js',
    './assets/js/transaction-form.js',
    './assets/js/accounts.js',
    './assets/js/savings.js',
    './assets/js/emi.js',
    './assets/js/analytics.js',
    './assets/js/reports.js',
    './assets/js/backup.js',
    './assets/js/settings.js',
    './assets/js/googleDrive.js',
    './assets/js/excelImporter.js',
    './assets/js/import.js',
    './assets/js/converter/bank-detector.js',
    './assets/js/converter/normalizer.js',
    './assets/js/converter/validator.js',
    './assets/js/converter/excel-parser.js',
    './assets/js/converter/pdf-parser.js',
    './assets/js/converter/ocr-parser.js',
    './assets/js/converter/excel-generator.js',
    './assets/js/converter/sample-data.js',
    './assets/js/statement-converter.js',
    './assets/js/app.js',
    './assets/vendor/xlsx/xlsx.full.min.js',
    './assets/images/icon-192.png',
    './assets/images/icon-512.png'
];

// ── Install ──────────────────────────────────────────────────
// Do NOT auto-skipWaiting here so existing users get a friendly
// "New Update Available — Tap to Refresh" banner instead of a jarring swap.
self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
});

// ── Messages (user tapped "Update Now") ──────────────────────
self.addEventListener('message', function(event) {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// ── Activate ─────────────────────────────────────────────────
self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(cacheNames) {
            return Promise.all(
                cacheNames.filter(function(name) {
                    return name !== CACHE_NAME;
                }).map(function(name) {
                    return caches.delete(name);
                })
            );
        }).then(function() {
            return self.clients.claim();
        })
    );
});

// ── Fetch ────────────────────────────────────────────────────
self.addEventListener('fetch', function(event) {
    if (event.request.method !== 'GET') return;

    // Bypass external APIs, fonts, and on-demand CDN scripts (PDF.js / Tesseract)
    if (event.request.url.includes('googleapis.com') ||
        event.request.url.includes('accounts.google.com') ||
        event.request.url.includes('fonts.googleapis.com') ||
        event.request.url.includes('fonts.gstatic.com') ||
        event.request.url.includes('cdnjs.cloudflare.com') ||
        event.request.url.includes('cdn.jsdelivr.net')) {
        return;
    }

    event.respondWith(
        caches.match(event.request).then(function(cachedResponse) {
            if (cachedResponse) {
                return cachedResponse;
            }
            return fetch(event.request).then(function(networkResponse) {
                if (networkResponse && networkResponse.status === 200 &&
                    networkResponse.type === 'basic') {
                    var responseClone = networkResponse.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        cache.put(event.request, responseClone);
                    });
                }
                return networkResponse;
            }).catch(function() {
                if (event.request.destination === 'document') {
                    return caches.match('./index.html');
                }
            });
        })
    );
});

// ── Mobile Notification Click ────────────────────────────────
self.addEventListener('notificationclick', function(event) {
    event.notification.close();

    if (event.action === 'dismiss') return;

    var targetView = (event.notification.data && event.notification.data.view) || 'transactions';
    var targetUrl = './?view=' + encodeURIComponent(targetView);

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
            for (var i = 0; i < clientList.length; i++) {
                var client = clientList[i];
                if ('focus' in client) {
                    client.postMessage({ type: 'OPEN_VIEW', view: targetView });
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(targetUrl);
            }
        })
    );
});
