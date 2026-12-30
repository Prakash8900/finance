/**
 * Fibbl – Service Worker
 * Offline caching + real mobile notifications (with sound/vibration) + instant PWA update detection.
 */

const CACHE_NAME = 'fibbl-cache-v12';

const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './config.js',
    './manifest.json',
    './assets/css/style.css',
    './assets/js/db.js',
    './assets/js/repository.js',
    './assets/js/native-bridge.js',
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
    './assets/js/monetization.js',
    './assets/js/app.js',
    './privacy-policy.html',
    './assets/vendor/xlsx/xlsx.full.min.js',
    './assets/vendor/pdfjs/pdf.min.js',
    './assets/vendor/pdfjs/pdf.worker.min.js',
    './assets/images/icon-192.png',
    './assets/images/icon-512.png'
];

// ── Install ──────────────────────────────────────────────────
// Use cache:'reload' so installing a new SW always pulls fresh files
// from the server instead of reusing a stale HTTP cache entry.
self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return Promise.all(
                ASSETS_TO_CACHE.map(function(url) {
                    return fetch(url, { cache: 'reload' }).then(function(res) {
                        if (res && res.ok) {
                            return cache.put(url, res);
                        }
                    }).catch(function() {
                        return cache.add(url);
                    });
                })
            );
        })
    );
});

// ── Messages (user tapped "Update" or requested version) ─────
self.addEventListener('message', function(event) {
    if (!event.data) return;
    if (event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    } else if (event.data.type === 'GET_VERSION' && event.ports && event.ports[0]) {
        event.ports[0].postMessage({ cache: CACHE_NAME });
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

    var url = event.request.url;

    // Always bypass version check, external APIs, fonts, and on-demand CDN scripts
    if (url.includes('version.json') ||
        url.includes('sw.js') ||
        url.includes('googleapis.com') ||
        url.includes('accounts.google.com') ||
        url.includes('fonts.googleapis.com') ||
        url.includes('fonts.gstatic.com') ||
        url.includes('cdnjs.cloudflare.com') ||
        url.includes('cdn.jsdelivr.net')) {
        return;
    }

    // Network-first for HTML navigation so installed PWAs stay fresh when online
    if (event.request.mode === 'navigate' || event.request.destination === 'document') {
        event.respondWith(
            fetch(event.request, { cache: 'no-store' }).then(function(networkResponse) {
                if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                    var clone = networkResponse.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        cache.put('./index.html', clone);
                    });
                }
                return networkResponse;
            }).catch(function() {
                return caches.match('./index.html');
            })
        );
        return;
    }

    // Atomic cache-first for JS/CSS/images tied to CACHE_NAME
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
