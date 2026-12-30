/**
 * Fibbl – Mobile-First App Controller
 * Manages mobile app shell, locked bottom nav indicator, privacy masking,
 * Undo toasts, deep-link notifications, quick-add sheet, and widgets.
 */
const App = (() => {

    let currentAccountId = null;
    let currentView = 'transactions';
    let confirmCallback = null;
    let hideBalances = false;
    let toastTimer = null;
    let toastActionCb = null;

    // ── Initialization ───────────────────────────────────────

    async function init() {
        try {
            await DB.init();
            await Repository.seedDefaults();

            var defaultAccount = await Repository.accounts.getDefault();
            if (defaultAccount) {
                currentAccountId = defaultAccount.id;
                document.getElementById('header-account-name').textContent = defaultAccount.name;
            }

            var darkMode = await Repository.settings.get('darkMode');
            applyDarkMode(darkMode);

            var masked = await Repository.settings.get('hideBalances');
            hideBalances = masked === true;
            updatePrivacyIcon();

            var currency = await Repository.settings.get('currency');
            if (currency) {
                document.getElementById('settings-currency').value = currency;
            }

            await TransactionList.initSortOrder();

            // Initialize all modules
            TransactionForm.init();
            AccountManager.init();
            ReportGenerator.init();
            BackupManager.init();
            SettingsManager.init();
            GoogleDriveService.init();
            ImportManager.init();
            if (typeof StatementConverter !== 'undefined') StatementConverter.init();
            SavingsManager.init();
            EMIManager.init();
            AnalyticsManager.init();
            NotificationCenter.init();
            if (typeof MonetizationManager !== 'undefined') MonetizationManager.init();

            bindEvents();

            // Handle deep link from mobile notification click (?view=emi, etc.)
            var params = new URLSearchParams(window.location.search);
            var startView = params.get('view');
            if (startView && ['transactions', 'savings', 'emi', 'analytics', 'import', 'settings'].indexOf(startView) !== -1) {
                navigateTo(startView);
            } else {
                await TransactionList.render();
                requestAnimationFrame(function() { setActiveNav('transactions'); });
            }

            await NotificationCenter.runChecks();
            if (typeof NativeBridge !== 'undefined') {
                await NativeBridge.init();
            }
            var isNativeApp = typeof NativeBridge !== 'undefined' && NativeBridge.isNative();
            if (isNativeApp) {
                var verLblNative = document.getElementById('app-version-label');
                if (verLblNative) verLblNative.textContent = APP_VERSION + ' (Android)';
                var updBtn = document.getElementById('btn-check-update');
                if (updBtn) {
                    var updStatus = document.getElementById('settings-update-status');
                    if (updStatus) updStatus.textContent = 'Offline Android build — updates via APK/Store';
                }
            } else {
                registerServiceWorker();
                initPWA();
            }
        } catch (e) {
            console.error('App initialization error:', e);
        }
    }

    // ── Event Bindings ───────────────────────────────────────

    function bindEvents() {
        var btnHam = document.getElementById('btn-hamburger');
        if (btnHam) btnHam.addEventListener('click', openSidebar);
        var sbOverlay = document.getElementById('sidebar-overlay');
        if (sbOverlay) sbOverlay.addEventListener('click', closeSidebar);

        // Privacy mask eye toggle
        var btnPrivacy = document.getElementById('btn-privacy-toggle');
        if (btnPrivacy) {
            btnPrivacy.addEventListener('click', async function() {
                hideBalances = !hideBalances;
                await Repository.settings.set('hideBalances', hideBalances);
                updatePrivacyIcon();
                refreshCurrentView();
                showToast(hideBalances ? 'Balances hidden' : 'Balances visible');
            });
        }

        // Toast action button (Undo)
        var toastAct = document.getElementById('toast-action');
        if (toastAct) {
            toastAct.addEventListener('click', function() {
                if (toastActionCb) {
                    var cb = toastActionCb;
                    toastActionCb = null;
                    document.getElementById('toast').classList.add('hidden');
                    cb();
                }
            });
        }

        // Sidebar nav items
        document.querySelectorAll('.sidebar-item').forEach(function(item) {
            item.addEventListener('click', function() {
                navigateTo(item.dataset.view);
            });
        });

        // Mobile bottom navigation tabs
        document.querySelectorAll('.bottom-nav-item[data-view]').forEach(function(btn) {
            btn.addEventListener('click', function() {
                navigateTo(btn.dataset.view);
            });
        });

        // Center FAB quick-add button
        var fab = document.getElementById('btn-fab-quick');
        if (fab) fab.addEventListener('click', showQuickSheet);

        var quickSheet = document.getElementById('dialog-quick-actions');
        if (quickSheet) {
            quickSheet.addEventListener('click', function(e) {
                if (e.target === quickSheet) hideQuickSheet();
            });
            quickSheet.querySelectorAll('[data-quick]').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    var action = btn.dataset.quick;
                    hideQuickSheet();
                    if (action === 'cashIn') TransactionForm.show('cashIn');
                    else if (action === 'cashOut') TransactionForm.show('cashOut');
                    else if (action === 'goal') { navigateTo('savings'); setTimeout(function() { SavingsManager.showGoalForm(); }, 80); }
                    else if (action === 'emi') { navigateTo('emi'); setTimeout(function() { EMIManager.showEmiForm(); }, 80); }
                    else if (action === 'import') navigateTo('import');
                });
            });
        }

        // Theme quick toggle inside drawer
        var themeQuick = document.getElementById('btn-sidebar-theme');
        if (themeQuick) {
            themeQuick.addEventListener('click', async function() {
                var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                var next = !isDark;
                await Repository.settings.set('darkMode', next);
                applyDarkMode(next);
                var sw = document.getElementById('toggle-dark-mode');
                if (sw) sw.checked = next;
                closeSidebar();
            });
        }

        // Filter pills
        document.querySelectorAll('.pill[data-filter]').forEach(function(pill) {
            pill.addEventListener('click', function() {
                TransactionList.setFilter(pill.dataset.filter);
            });
        });

        // Date navigation
        document.getElementById('btn-date-prev').addEventListener('click', function() { TransactionList.navigatePrev(); });
        document.getElementById('btn-date-next').addEventListener('click', function() { TransactionList.navigateNext(); });

        // Cash In / Cash Out buttons
        document.getElementById('btn-add-cash-in').addEventListener('click', function() { TransactionForm.show('cashIn'); });
        document.getElementById('btn-add-cash-out').addEventListener('click', function() { TransactionForm.show('cashOut'); });

        // Overview shortcut buttons
        var btnJumpImport = document.getElementById('btn-quick-import');
        if (btnJumpImport) btnJumpImport.addEventListener('click', function() { navigateTo('import'); });
        var btnJumpReport = document.getElementById('btn-quick-report');
        if (btnJumpReport) btnJumpReport.addEventListener('click', function() { ReportGenerator.show(); });
        var btnJumpSavings = document.getElementById('btn-widget-savings-open');
        if (btnJumpSavings) btnJumpSavings.addEventListener('click', function() { navigateTo('savings'); });
        var btnJumpEmi = document.getElementById('btn-widget-emi-open');
        if (btnJumpEmi) btnJumpEmi.addEventListener('click', function() { navigateTo('emi'); });

        // Transaction row tap
        document.getElementById('transaction-list').addEventListener('click', function(e) {
            var row = e.target.closest('.tx-row');
            if (row) TransactionForm.show(null, parseInt(row.dataset.id, 10));
        });

        // Search & Menu
        document.getElementById('btn-search').addEventListener('click', showSearch);
        document.getElementById('btn-menu').addEventListener('click', showFilterMenu);

        document.getElementById('search-input').addEventListener('input', function() {
            TransactionList.setSearch(this.value);
        });
        document.getElementById('btn-search-clear').addEventListener('click', function() {
            document.getElementById('search-input').value = '';
            TransactionList.clearSearch();
            hideSearch();
        });
        document.getElementById('dialog-search').addEventListener('click', function(e) {
            if (e.target === this) hideSearch();
        });

        document.getElementById('dialog-filter').addEventListener('click', function(e) {
            if (e.target === this) hideFilterMenu();
            var item = e.target.closest('.filter-menu-item');
            if (item) {
                handleFilterAction(item.dataset.action);
                hideFilterMenu();
            }
        });

        var btnImportBack = document.getElementById('btn-import-back');
        if (btnImportBack) btnImportBack.addEventListener('click', showTransactionView);

        // Date picker
        document.getElementById('btn-date-ok').addEventListener('click', function() {
            var v = document.getElementById('filter-date-input').value;
            if (v) TransactionList.setDateFilter(v);
            document.getElementById('dialog-date-picker').classList.add('hidden');
        });
        document.getElementById('btn-date-cancel').addEventListener('click', function() {
            document.getElementById('dialog-date-picker').classList.add('hidden');
        });
        document.getElementById('dialog-date-picker').addEventListener('click', function(e) {
            if (e.target === this) this.classList.add('hidden');
        });

        // Date range picker
        document.getElementById('btn-range-ok').addEventListener('click', function() {
            var start = document.getElementById('range-start-date').value;
            var end = document.getElementById('range-end-date').value;
            if (start && end) TransactionList.setDateRange(start, end);
            document.getElementById('dialog-date-range').classList.add('hidden');
        });
        document.getElementById('btn-range-cancel').addEventListener('click', function() {
            document.getElementById('dialog-date-range').classList.add('hidden');
        });
        document.getElementById('dialog-date-range').addEventListener('click', function(e) {
            if (e.target === this) this.classList.add('hidden');
        });

        // Confirm dialog
        document.getElementById('btn-confirm-ok').addEventListener('click', function() {
            document.getElementById('dialog-confirm').classList.add('hidden');
            if (confirmCallback) {
                confirmCallback();
                confirmCallback = null;
            }
        });
        document.getElementById('btn-confirm-cancel').addEventListener('click', function() {
            document.getElementById('dialog-confirm').classList.add('hidden');
            confirmCallback = null;
        });
        document.getElementById('dialog-confirm').addEventListener('click', function(e) {
            if (e.target === this) {
                this.classList.add('hidden');
                confirmCallback = null;
            }
        });

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') closeAllDialogs();
        });
    }

    // ── Privacy Helper ───────────────────────────────────────

    function isBalanceHidden() { return hideBalances; }

    function updatePrivacyIcon() {
        var btn = document.getElementById('btn-privacy-toggle');
        if (!btn) return;
        btn.setAttribute('aria-label', hideBalances ? 'Show balances' : 'Hide balances');
        btn.innerHTML = hideBalances
            ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
            : '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    }

    function refreshCurrentView() {
        if (currentView === 'transactions') TransactionList.render();
        else if (currentView === 'savings') SavingsManager.render();
        else if (currentView === 'emi') EMIManager.render();
        else if (currentView === 'analytics') AnalyticsManager.render();
    }

    // ── Navigation ───────────────────────────────────────────

    function scrollTopViewport() {
        var vp = document.getElementById('app-viewport');
        if (vp) vp.scrollTop = 0;
    }

    function openSidebar() {
        document.getElementById('sidebar').classList.add('open');
        document.getElementById('sidebar-overlay').classList.add('open');
    }

    function closeSidebar() {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebar-overlay').classList.remove('open');
    }

    function setActiveNav(view) {
        currentView = view;
        document.querySelectorAll('.sidebar-item').forEach(function(item) {
            item.classList.toggle('active', item.dataset.view === view);
        });
        var navItems = document.querySelectorAll('.bottom-nav-item[data-view]');
        var activeBtn = null;
        navItems.forEach(function(btn) {
            var isMatch = btn.dataset.view === view;
            btn.classList.toggle('active', isMatch);
            if (isMatch) activeBtn = btn;
        });
        var indicator = document.getElementById('bottom-nav-indicator');
        if (indicator) {
            if (activeBtn) {
                indicator.style.opacity = '1';
                indicator.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
                indicator.style.width = activeBtn.offsetWidth + 'px';
            } else {
                indicator.style.opacity = '0';
            }
        }
    }

    function hideAllHeadersAndViews() {
        document.querySelectorAll('.header').forEach(function(h) { h.classList.add('hidden'); });
        document.querySelectorAll('.view').forEach(function(v) { v.classList.add('hidden'); });
    }

    function navigateTo(view) {
        closeSidebar();
        switch (view) {
            case 'transactions':
                showTransactionView();
                break;
            case 'savings':
                hideAllHeadersAndViews();
                document.getElementById('main-header').classList.remove('hidden');
                document.getElementById('view-savings').classList.remove('hidden');
                setActiveNav('savings');
                scrollTopViewport();
                SavingsManager.render();
                break;
            case 'emi':
                hideAllHeadersAndViews();
                document.getElementById('main-header').classList.remove('hidden');
                document.getElementById('view-emi').classList.remove('hidden');
                setActiveNav('emi');
                scrollTopViewport();
                EMIManager.render();
                break;
            case 'analytics':
                hideAllHeadersAndViews();
                document.getElementById('main-header').classList.remove('hidden');
                document.getElementById('view-analytics').classList.remove('hidden');
                setActiveNav('analytics');
                scrollTopViewport();
                AnalyticsManager.render();
                break;
            case 'accounts':
                showTransactionView();
                AccountManager.showSelector();
                break;
            case 'import':
                showImportView();
                break;
            case 'settings':
            case 'about':
                SettingsManager.show();
                setActiveNav('settings');
                scrollTopViewport();
                break;
        }
    }

    function showTransactionView() {
        hideAllHeadersAndViews();
        document.getElementById('main-header').classList.remove('hidden');
        document.getElementById('view-transactions').classList.remove('hidden');
        setActiveNav('transactions');
        scrollTopViewport();
        TransactionList.render();
    }

    function showImportView() {
        hideAllHeadersAndViews();
        document.getElementById('import-header').classList.remove('hidden');
        document.getElementById('view-import').classList.remove('hidden');
        setActiveNav('import');
        scrollTopViewport();
        if (typeof StatementConverter !== 'undefined') StatementConverter.populateTargetAccounts();
    }

    // ── Quick Add Sheet ──────────────────────────────────────

    function showQuickSheet() { document.getElementById('dialog-quick-actions').classList.remove('hidden'); }
    function hideQuickSheet() { document.getElementById('dialog-quick-actions').classList.add('hidden'); }

    // ── Quick Overview Widgets ───────────────────────────────

    async function refreshQuickWidgets() {
        var currency = getCurrency();
        var fmt = function(n) { return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }); };
        var m = function(txt) { return hideBalances ? '•••••' : txt; };

        var savBody = document.getElementById('widget-savings-body');
        if (savBody) {
            var goals = await Repository.savingsGoals.getAll();
            if (goals.length === 0) {
                savBody.innerHTML = '<div class="widget-empty">No goals yet. Tap Manage to start saving.</div>';
            } else {
                var html = '';
                var showGoals = goals.slice(0, 3);
                for (var i = 0; i < showGoals.length; i++) {
                    var g = showGoals[i];
                    var pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
                    html += '<div class="widget-item">' +
                        '<div class="widget-item-top"><span>' + escapeHtml(g.name) + '</span><span class="tabular">' + pct + '%</span></div>' +
                        '<div class="goal-progress-bar compact"><div class="goal-progress-fill" style="width:' + pct + '%;background:' + escapeHtml(g.color || '#059669') + '"></div></div>' +
                        '<div class="widget-item-sub tabular">' + m(currency + ' ' + fmt(g.currentAmount) + ' of ' + currency + ' ' + fmt(g.targetAmount)) + '</div>' +
                    '</div>';
                }
                savBody.innerHTML = html;
            }
        }

        var emiBody = document.getElementById('widget-emi-body');
        if (emiBody) {
            var emis = await Repository.emis.getAll();
            var now = new Date();
            var monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
            var pending = emis.filter(function(e) { return e.paidMonths < e.tenureMonths && e.lastPaidMonth !== monthKey; });
            if (pending.length === 0) {
                emiBody.innerHTML = '<div class="widget-empty">' + (emis.length > 0 ? 'All EMIs paid for this month.' : 'Add loans or bills to track due dates.') + '</div>';
            } else {
                var ehtml = '';
                var showEmis = pending.slice(0, 3);
                for (var j = 0; j < showEmis.length; j++) {
                    var em = showEmis[j];
                    var daysInM = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                    var dueDay = Math.min(Math.max(parseInt(em.dueDay, 10) || 1, 1), daysInM);
                    var diff = dueDay - now.getDate();
                    var dueTxt = diff < 0 ? Math.abs(diff) + 'd overdue' : (diff === 0 ? 'Due today' : 'In ' + diff + 'd');
                    var dueCls = diff < 0 ? 'status-overdue' : (diff <= 5 ? 'status-due' : 'status-upcoming');
                    ehtml += '<div class="widget-emi-row">' +
                        '<div><div class="widget-emi-name">' + escapeHtml(em.name) + '</div><div class="widget-emi-meta ' + dueCls + '">' + dueTxt + '</div></div>' +
                        '<div class="widget-emi-amt tabular">' + m(currency + ' ' + fmt(em.emiAmount)) + '</div>' +
                    '</div>';
                }
                emiBody.innerHTML = ehtml;
            }
        }
    }

    function escapeHtml(str) {
        var d = document.createElement('div');
        d.textContent = str === null || str === undefined ? '' : String(str);
        return d.innerHTML;
    }

    // ── Search & Filter Menu ─────────────────────────────────

    function showSearch() {
        document.getElementById('dialog-search').classList.remove('hidden');
        document.getElementById('search-input').value = '';
        setTimeout(function() { document.getElementById('search-input').focus(); }, 100);
    }
    function hideSearch() { document.getElementById('dialog-search').classList.add('hidden'); }
    function showFilterMenu() { document.getElementById('dialog-filter').classList.remove('hidden'); }
    function hideFilterMenu() { document.getElementById('dialog-filter').classList.add('hidden'); }

    function handleFilterAction(action) {
        switch (action) {
            case 'keyword-search': showSearch(); break;
            case 'filter-date': showDatePicker(); break;
            case 'filter-date-range': showDateRange(); break;
            case 'report': ReportGenerator.show(); break;
            case 'sort-asc': TransactionList.setSortOrder('asc'); showToast('Sort: Oldest First'); break;
            case 'sort-desc': TransactionList.setSortOrder('desc'); showToast('Sort: Newest First'); break;
            case 'share-app': shareApp(); break;
            case 'install-app': triggerInstall(); break;
        }
    }

    function showDatePicker() {
        document.getElementById('filter-date-input').value = toISODate(new Date());
        document.getElementById('dialog-date-picker').classList.remove('hidden');
    }

    function showDateRange() {
        var now = new Date();
        document.getElementById('range-start-date').value = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
        document.getElementById('range-end-date').value = toISODate(now);
        document.getElementById('dialog-date-range').classList.remove('hidden');
    }

    function toISODate(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function closeAllDialogs() {
        document.querySelectorAll('.dialog-overlay').forEach(function(d) { d.classList.add('hidden'); });
        if (!document.getElementById('view-transaction-form').classList.contains('hidden')) TransactionForm.hide();
        if (!document.getElementById('view-settings').classList.contains('hidden')) SettingsManager.hide();
        closeSidebar();
    }

    // ── Dark Mode ────────────────────────────────────────────

    function applyDarkMode(enabled) {
        document.documentElement.setAttribute('data-theme', enabled ? 'dark' : 'light');
        var themeMeta = document.querySelector('meta[name="theme-color"]');
        if (themeMeta) themeMeta.setAttribute('content', enabled ? '#0B1120' : '#0B2545');
        if (typeof NativeBridge !== 'undefined' && NativeBridge.syncStatusBar) {
            NativeBridge.syncStatusBar(Boolean(enabled));
        }
    }

    // ── Toast (with optional Undo button) ────────────────────

    function showToast(message, actionLabel, actionCb) {
        var toast = document.getElementById('toast');
        var msgEl = document.getElementById('toast-msg');
        var actEl = document.getElementById('toast-action');
        if (msgEl) msgEl.textContent = message;
        else toast.textContent = message;

        if (actEl) {
            if (actionLabel && typeof actionCb === 'function') {
                actEl.textContent = actionLabel;
                actEl.classList.remove('hidden');
                toastActionCb = actionCb;
            } else {
                actEl.classList.add('hidden');
                toastActionCb = null;
            }
        }

        toast.classList.remove('hidden');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function() {
            toast.classList.add('hidden');
            toastActionCb = null;
        }, actionLabel ? 5000 : 2500);
    }

    function showConfirm(message, callback) {
        document.getElementById('confirm-message').textContent = message;
        confirmCallback = callback;
        document.getElementById('dialog-confirm').classList.remove('hidden');
    }

    function getCurrentAccountId() { return currentAccountId; }
    function setCurrentAccountId(id) { currentAccountId = id; }
    function getCurrency() {
        var el = document.getElementById('settings-currency');
        return el ? (el.value || APP_CONFIG.CURRENCY_SYMBOL) : APP_CONFIG.CURRENCY_SYMBOL;
    }

    // ── Service Worker & Instant Installed-PWA Updates ───────
    var APP_VERSION = '2.6';
    var APP_CACHE_TAG = 'fibbl-cache-v12';
    var swRegistration = null;
    var waitingWorkerRef = null;
    var updateCheckInFlight = false;

    function showUpdateBanner(worker, remoteVer) {
        if (worker) waitingWorkerRef = worker;
        var banner = document.getElementById('app-update-banner');
        if (banner) {
            var sub = banner.querySelector('.pwa-banner-sub');
            if (sub && remoteVer) {
                sub.textContent = 'Version ' + remoteVer + ' ready · Data stays safe';
            }
            banner.classList.remove('hidden');
        }
        var statusEl = document.getElementById('settings-update-status');
        if (statusEl) {
            statusEl.textContent = remoteVer
                ? ('Update v' + remoteVer + ' available — tap Update!')
                : 'New update ready — tap Update!';
            statusEl.className = 'settings-item-sub emerald';
        }
    }

    async function applyAppUpdate() {
        var banner = document.getElementById('app-update-banner');
        if (banner) banner.classList.add('hidden');
        showToast('Updating Fibbl...');

        if (waitingWorkerRef) {
            waitingWorkerRef.postMessage({ type: 'SKIP_WAITING' });
            // Safety fallback if controllerchange doesn't fire within 2.5s
            setTimeout(function() {
                window.location.reload();
            }, 2500);
            return;
        }

        // Fallback for older installed PWAs with stuck caches (never touches IndexedDB!)
        try {
            if ('caches' in window) {
                var keys = await caches.keys();
                await Promise.all(keys.map(function(k) { return caches.delete(k); }));
            }
            if (swRegistration) {
                await swRegistration.update().catch(function() {});
                if (swRegistration.waiting) {
                    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
                    setTimeout(function() { window.location.reload(); }, 1500);
                    return;
                }
            }
        } catch (_e) {}
        window.location.reload();
    }

    async function checkForAppUpdate(manual) {
        if (updateCheckInFlight) return;
        updateCheckInFlight = true;
        var statusEl = document.getElementById('settings-update-status');
        if (manual && statusEl) {
            statusEl.textContent = 'Checking for updates...';
            statusEl.className = 'settings-item-sub';
        }
        try {
            if (swRegistration) {
                await swRegistration.update().catch(function() {});
                if (swRegistration.waiting && navigator.serviceWorker.controller) {
                    showUpdateBanner(swRegistration.waiting);
                    if (manual) showToast('New update available! Tap Update.');
                    return;
                }
            }
            var res = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
            if (res && res.ok) {
                var info = await res.json();
                var isNew = (info.cache && info.cache !== APP_CACHE_TAG) || (info.version && info.version !== APP_VERSION);
                if (isNew) {
                    if (swRegistration) await swRegistration.update().catch(function() {});
                    showUpdateBanner(swRegistration ? swRegistration.waiting : null, info.version);
                    if (manual) showToast('Update v' + info.version + ' found! Tap Update.');
                    return;
                }
            }
            if (statusEl) {
                statusEl.textContent = 'You are on the latest version (' + APP_VERSION + ')';
                statusEl.className = 'settings-item-sub emerald';
            }
            if (manual) showToast('App is already up to date!');
        } catch (_err) {
            if (manual) {
                if (statusEl) {
                    statusEl.textContent = 'Check internet connection to update';
                    statusEl.className = 'settings-item-sub';
                }
                showToast('Could not check — check internet');
            }
        } finally {
            updateCheckInFlight = false;
        }
    }

    function registerServiceWorker() {
        var verLbl = document.getElementById('app-version-label');
        if (verLbl) verLbl.textContent = APP_VERSION;

        var btnUpdate = document.getElementById('btn-app-update');
        if (btnUpdate) {
            btnUpdate.addEventListener('click', applyAppUpdate);
        }

        var btnDismiss = document.getElementById('btn-app-update-dismiss');
        if (btnDismiss) {
            btnDismiss.addEventListener('click', function() {
                var banner = document.getElementById('app-update-banner');
                if (banner) banner.classList.add('hidden');
            });
        }

        if (!('serviceWorker' in navigator)) {
            checkForAppUpdate(false);
            return;
        }

        var refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', function() {
            if (!refreshing) {
                refreshing = true;
                window.location.reload();
            }
        });

        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function(reg) {
            swRegistration = reg;

            // Check immediately on launch
            reg.update().catch(function() {});
            setTimeout(function() { checkForAppUpdate(false); }, 1500);

            if (reg.waiting && navigator.serviceWorker.controller) {
                showUpdateBanner(reg.waiting);
            }

            reg.addEventListener('updatefound', function() {
                var newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener('statechange', function() {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        showUpdateBanner(newWorker);
                    }
                });
            });

            // Re-check whenever user opens app again, focuses window, or reconnects online
            document.addEventListener('visibilitychange', function() {
                if (document.visibilityState === 'visible') {
                    checkForAppUpdate(false);
                }
            });
            window.addEventListener('focus', function() { checkForAppUpdate(false); });
            window.addEventListener('online', function() { checkForAppUpdate(false); });

            // Periodic background check every 30 minutes while app stays open
            setInterval(function() { checkForAppUpdate(false); }, 30 * 60 * 1000);
        }).catch(function() {
            checkForAppUpdate(false);
        });
    }

    var deferredInstallPrompt = null;
    var PWA_DISMISSED_KEY = 'fibbl_pwa_dismissed';

    function initPWA() {
        window.addEventListener('beforeinstallprompt', function(e) {
            e.preventDefault();
            deferredInstallPrompt = e;
            var dismissedAt = parseInt(localStorage.getItem(PWA_DISMISSED_KEY) || '0', 10);
            if ((Date.now() - dismissedAt) / 86400000 > 7) {
                setTimeout(function() {
                    var b = document.getElementById('pwa-install-banner');
                    if (b) b.classList.remove('hidden');
                }, 12000);
            }
        });
        window.addEventListener('appinstalled', function() {
            var b = document.getElementById('pwa-install-banner');
            if (b) b.classList.add('hidden');
            deferredInstallPrompt = null;
            showToast('Fibbl installed!');
        });

        var installBtn = document.getElementById('pwa-install-btn');
        if (installBtn) installBtn.addEventListener('click', triggerInstall);
        var dismissBtn = document.getElementById('pwa-dismiss-btn');
        if (dismissBtn) dismissBtn.addEventListener('click', function() {
            document.getElementById('pwa-install-banner').classList.add('hidden');
            localStorage.setItem(PWA_DISMISSED_KEY, Date.now().toString());
        });
        var iosClose = document.getElementById('ios-tip-close');
        var iosDone = document.getElementById('ios-tip-done');
        if (iosClose) iosClose.addEventListener('click', function() { document.getElementById('ios-install-tip').classList.add('hidden'); });
        if (iosDone) iosDone.addEventListener('click', function() {
            document.getElementById('ios-install-tip').classList.add('hidden');
            localStorage.setItem(PWA_DISMISSED_KEY, Date.now().toString());
        });
    }

    function triggerInstall() {
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            deferredInstallPrompt.userChoice.then(function(r) {
                if (r.outcome === 'accepted') showToast('Installing Fibbl...');
                else localStorage.setItem(PWA_DISMISSED_KEY, Date.now().toString());
                deferredInstallPrompt = null;
                document.getElementById('pwa-install-banner').classList.add('hidden');
            });
        } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
            document.getElementById('ios-install-tip').classList.remove('hidden');
        } else {
            showToast('Use browser menu → Add to Home Screen');
        }
    }

    function shareApp() {
        var shareData = {
            title: 'Fibbl — Smart Cash Book',
            text: 'Track cash flow, savings goals, EMIs & bank statements offline.',
            url: 'https://fiibble.netlify.app'
        };
        if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
            NativeBridge.shareAppText(shareData.title, shareData.text, shareData.url);
            return;
        }
        if (navigator.share) navigator.share(shareData).catch(function() {});
        else if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(window.location.href).then(function() { showToast('Link copied!'); }).catch(function() {});
        }
    }

    return {
        init: init,
        navigateTo: navigateTo,
        getCurrentAccountId: getCurrentAccountId,
        setCurrentAccountId: setCurrentAccountId,
        getCurrency: getCurrency,
        isBalanceHidden: isBalanceHidden,
        applyDarkMode: applyDarkMode,
        showToast: showToast,
        showConfirm: showConfirm,
        openSidebar: openSidebar,
        closeSidebar: closeSidebar,
        showTransactionView: showTransactionView,
        showImportView: showImportView,
        refreshQuickWidgets: refreshQuickWidgets,
        checkForAppUpdate: checkForAppUpdate
    };
})();

document.addEventListener('DOMContentLoaded', function() {
    App.init();
    window.addEventListener('resize', function() {
        var activeBtn = document.querySelector('.bottom-nav-item.active[data-view]');
        var indicator = document.getElementById('bottom-nav-indicator');
        if (activeBtn && indicator) {
            indicator.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
            indicator.style.width = activeBtn.offsetWidth + 'px';
        }
    });
});
