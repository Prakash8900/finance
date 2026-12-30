/**
 * Fibbl – Settings Module
 * Handles dark mode, currency, and settings view interactions.
 */
const SettingsManager = (() => {

    // ── Show Settings ────────────────────────────────────────

    function show() {
        document.getElementById('main-header').classList.add('hidden');
        document.getElementById('form-header').classList.add('hidden');
        document.getElementById('import-header').classList.add('hidden');
        document.getElementById('settings-header').classList.remove('hidden');

        document.querySelectorAll('.view').forEach(function(v) { v.classList.add('hidden'); });
        document.getElementById('view-settings').classList.remove('hidden');

        loadSettings();
    }

    function hide() {
        App.showTransactionView();
    }

    // ── Load Settings ────────────────────────────────────────

    async function loadSettings() {
        var darkMode = await Repository.settings.get('darkMode');
        document.getElementById('toggle-dark-mode').checked = darkMode === true;

        var currency = await Repository.settings.get('currency');
        document.getElementById('settings-currency').value = currency || APP_CONFIG.CURRENCY_SYMBOL;

        var threshold = await Repository.settings.get('lowBalanceThreshold');
        var thresholdEl = document.getElementById('settings-low-balance');
        if (thresholdEl) thresholdEl.value = threshold !== null ? threshold : 2000;

        var alertsEnabled = await Repository.settings.get('browserAlerts');
        var alertsEl = document.getElementById('toggle-browser-alerts');
        if (alertsEl) {
            if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
                var nPerm = await NativeBridge.getNativeNotifPermission();
                alertsEl.checked = alertsEnabled === true && nPerm === 'granted';
            } else {
                alertsEl.checked = alertsEnabled === true && ('Notification' in window && Notification.permission === 'granted');
            }
        }

        var soundVal = await Repository.settings.get('notificationSound');
        var soundEl = document.getElementById('toggle-notif-sound');
        if (soundEl) soundEl.checked = soundVal !== false;

        if (typeof NotificationCenter !== 'undefined') NotificationCenter.updatePermissionUI();

        await refreshSecurityUI();

        // Google Drive status
        updateGDriveStatus();
    }

    async function refreshSecurityUI() {
        if (typeof NativeBridge === 'undefined') return;
        var locked = await NativeBridge.isLockEnabled();
        var lockToggle = document.getElementById('toggle-app-lock');
        var lockStatus = document.getElementById('settings-lock-status');
        var bioToggle = document.getElementById('toggle-biometric-lock');
        var bioStatus = document.getElementById('settings-bio-status');

        if (lockToggle) lockToggle.checked = locked;
        if (lockStatus) {
            lockStatus.textContent = locked ? 'Active — locks after 30s in background' : 'Protect your cash book with a private PIN';
            lockStatus.className = locked ? 'settings-item-sub emerald' : 'settings-item-sub';
        }

        var bioSupported = NativeBridge.isBiometricSupported();
        var bioOn = await NativeBridge.isBiometricEnabled();
        var bioReason = NativeBridge.getBiometricReason ? NativeBridge.getBiometricReason() : '';
        if (bioToggle) {
            bioToggle.checked = bioSupported && locked && bioOn;
            bioToggle.disabled = !NativeBridge.isNative();
        }
        if (bioStatus) {
            if (!NativeBridge.isNative()) {
                bioStatus.textContent = 'Available in the Fibbl Android app';
            } else if (!bioSupported) {
                bioStatus.textContent = bioReason || 'No fingerprint or face lock enrolled on phone';
            } else if (!locked) {
                bioStatus.textContent = 'Tap switch to set PIN & enable Biometric Unlock';
            } else {
                bioStatus.textContent = bioOn ? 'Active on this device' : 'Off — using 4-digit PIN only';
            }
            bioStatus.className = (bioSupported && locked && bioOn) ? 'settings-item-sub emerald' : 'settings-item-sub';
        }
    }

    function updateGDriveStatus() {
        var configured = APP_CONFIG.GOOGLE_CLIENT_ID && APP_CONFIG.GOOGLE_CLIENT_ID.length > 0;
        var statusEl = document.getElementById('gdrive-status');
        if (!statusEl) return;

        if (configured) {
            statusEl.querySelector('.settings-item-label').textContent = 'Google Drive connected';
            statusEl.querySelector('.settings-item-label').classList.remove('gdrive-not-configured');
        } else {
            statusEl.querySelector('.settings-item-label').textContent = 'Google Drive is not configured.';
            statusEl.querySelector('.settings-item-label').classList.add('gdrive-not-configured');
        }
    }

    // ── Dark Mode & Currency ─────────────────────────────────

    async function toggleDarkMode(enabled) {
        await Repository.settings.set('darkMode', enabled);
        App.applyDarkMode(enabled);
    }

    async function updateCurrency(symbol) {
        if (symbol) {
            await Repository.settings.set('currency', symbol);
            TransactionList.render();
            App.showToast('Currency updated to ' + symbol);
        }
    }

    // ── Custom Categories Manager ────────────────────────────

    let catTabType = 'cashOut';

    async function renderCategoriesList() {
        var listEl = document.getElementById('cat-manager-list');
        if (!listEl) return;
        var cats = await Repository.categories.getByType(catTabType);
        if (cats.length === 0) {
            listEl.innerHTML = '<div class="muted-note">No categories yet. Add one above.</div>';
            return;
        }
        var html = '';
        for (var i = 0; i < cats.length; i++) {
            var c = cats[i];
            var d = document.createElement('div');
            d.textContent = c.name;
            html += '<div class="cat-mgr-row">' +
                '<span>' + d.innerHTML + '</span>' +
                '<button type="button" class="icon-btn-sm cat-mgr-del" data-id="' + c.id + '" aria-label="Delete category">×</button>' +
            '</div>';
        }
        listEl.innerHTML = html;
        listEl.querySelectorAll('.cat-mgr-del').forEach(function(btn) {
            btn.addEventListener('click', async function() {
                await Repository.categories.remove(parseInt(btn.dataset.id, 10));
                renderCategoriesList();
                App.showToast('Category deleted');
            });
        });
    }

    function showCategoriesDialog() {
        document.getElementById('dialog-categories').classList.remove('hidden');
        renderCategoriesList();
    }

    function hideCategoriesDialog() {
        document.getElementById('dialog-categories').classList.add('hidden');
    }

    async function addCategory() {
        var input = document.getElementById('cat-new-input');
        var name = input.value.trim();
        if (!name) { App.showToast('Enter a category name'); return; }
        var created = await Repository.categories.create({ name: name, type: catTabType });
        if (!created) {
            App.showToast('Category already exists');
            return;
        }
        input.value = '';
        renderCategoriesList();
        App.showToast('Category added');
    }

    // ── Init ─────────────────────────────────────────────────

    function init() {
        document.getElementById('btn-settings-back').addEventListener('click', hide);

        document.getElementById('toggle-dark-mode').addEventListener('change', function() {
            toggleDarkMode(this.checked);
        });

        document.getElementById('settings-currency').addEventListener('change', function() {
            updateCurrency(this.value.trim());
        });

        var lowBalEl = document.getElementById('settings-low-balance');
        if (lowBalEl) {
            lowBalEl.addEventListener('change', async function() {
                var val = parseFloat(this.value);
                if (isNaN(val) || val < 0) val = 0;
                await Repository.settings.set('lowBalanceThreshold', val);
                App.showToast('Alert threshold updated');
                if (typeof NotificationCenter !== 'undefined') NotificationCenter.runChecks();
            });
        }

        var alertsEl = document.getElementById('toggle-browser-alerts');
        if (alertsEl) {
            alertsEl.addEventListener('change', async function() {
                if (this.checked) {
                    var ok = await NotificationCenter.requestBrowserPermission();
                    this.checked = ok;
                } else {
                    await Repository.settings.set('browserAlerts', false);
                    NotificationCenter.updatePermissionUI();
                    App.showToast('Phone pop-up alerts disabled');
                }
            });
        }

        var soundEl = document.getElementById('toggle-notif-sound');
        if (soundEl) {
            soundEl.addEventListener('change', async function() {
                await Repository.settings.set('notificationSound', this.checked);
                if (this.checked && typeof NotificationCenter !== 'undefined') {
                    NotificationCenter.playChime(true);
                    App.showToast('Notification sound ON');
                } else {
                    App.showToast('Notification sound OFF');
                }
            });
        }

        var btnCheckUpdate = document.getElementById('btn-check-update');
        if (btnCheckUpdate) {
            btnCheckUpdate.addEventListener('click', function() {
                if (App.checkForAppUpdate) App.checkForAppUpdate(true);
            });
        }

        // Security & App Lock bindings
        var lockToggleEl = document.getElementById('toggle-app-lock');
        if (lockToggleEl) {
            lockToggleEl.addEventListener('change', async function() {
                if (typeof NativeBridge === 'undefined') return;
                if (this.checked) {
                    this.checked = false;
                    NativeBridge.openSetupPin();
                } else {
                    this.checked = true;
                    NativeBridge.openDisablePin();
                }
            });
        }

        var bioToggleEl = document.getElementById('toggle-biometric-lock');
        if (bioToggleEl) {
            bioToggleEl.addEventListener('change', async function() {
                if (typeof NativeBridge === 'undefined') return;
                if (!NativeBridge.isNative()) {
                    this.checked = false;
                    App.showToast('Biometric unlock requires the Android app');
                    return;
                }
                if (this.checked) {
                    const okBio = await NativeBridge.verifyBiometricNow();
                    if (!okBio) {
                        this.checked = false;
                        await refreshSecurityUI();
                        return;
                    }
                    const lockedNow = await NativeBridge.isLockEnabled();
                    if (!lockedNow) {
                        this.checked = false;
                        NativeBridge.openSetupPin({ autoEnableBiometric: true });
                        return;
                    }
                }
                await NativeBridge.setBiometricEnabled(this.checked);
                await refreshSecurityUI();
                App.showToast(this.checked ? 'Fingerprint / Face Unlock ON' : 'Biometric unlock OFF');
            });
        }

        var btnChangePin = document.getElementById('btn-change-pin');
        if (btnChangePin) {
            btnChangePin.addEventListener('click', function() {
                if (typeof NativeBridge !== 'undefined') NativeBridge.openSetupPin();
            });
        }

        var btnLockNow = document.getElementById('btn-lock-now');
        if (btnLockNow) {
            btnLockNow.addEventListener('click', function() {
                if (typeof NativeBridge !== 'undefined') NativeBridge.lockNow();
            });
        }

        var btnTestAlert = document.getElementById('btn-test-notification');
        if (btnTestAlert) {
            btnTestAlert.addEventListener('click', async function() {
                var sentOS = await NotificationCenter.push({
                    title: 'Fibbl Mobile Alert',
                    message: 'Notifications are working! You will get EMI, budget, and savings reminders here.',
                    type: 'system',
                    severity: 'success',
                    actionView: 'transactions',
                    force: true
                });
                if (sentOS) {
                    App.showToast('Sent to phone notification shade!');
                } else {
                    App.showToast('Saved in-app alert (enable phone alerts above)');
                }
            });
        }

        var btnManageBudgets = document.getElementById('btn-settings-budgets');
        if (btnManageBudgets) {
            btnManageBudgets.addEventListener('click', function() {
                App.navigateTo('analytics');
                setTimeout(function() {
                    if (typeof AnalyticsManager !== 'undefined') AnalyticsManager.showBudgetDialog();
                }, 150);
            });
        }

        // Custom categories dialog
        var btnOpenCats = document.getElementById('btn-settings-categories');
        if (btnOpenCats) btnOpenCats.addEventListener('click', showCategoriesDialog);

        var btnCloseCats = document.getElementById('btn-cat-close');
        if (btnCloseCats) btnCloseCats.addEventListener('click', hideCategoriesDialog);

        var catOverlay = document.getElementById('dialog-categories');
        if (catOverlay) catOverlay.addEventListener('click', function(e) { if (e.target === catOverlay) hideCategoriesDialog(); });

        var btnAddCat = document.getElementById('btn-cat-add');
        if (btnAddCat) btnAddCat.addEventListener('click', addCategory);

        document.querySelectorAll('.cat-tab-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                catTabType = btn.dataset.ctype;
                document.querySelectorAll('.cat-tab-btn').forEach(function(b) {
                    b.classList.toggle('active', b === btn);
                });
                renderCategoriesList();
            });
        });

        // Google Drive buttons
        document.getElementById('btn-gdrive-backup').addEventListener('click', function() {
            if (!APP_CONFIG.GOOGLE_CLIENT_ID) {
                App.showToast('Google Drive is not configured');
                return;
            }
            GoogleDriveService.backup();
        });

        document.getElementById('btn-gdrive-restore').addEventListener('click', function() {
            if (!APP_CONFIG.GOOGLE_CLIENT_ID) {
                App.showToast('Google Drive is not configured');
                return;
            }
            GoogleDriveService.restore();
        });
    }

    return {
        show: show,
        hide: hide,
        init: init,
        loadSettings: loadSettings,
        refreshSecurityUI: refreshSecurityUI
    };
})();
