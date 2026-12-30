/**
 * Fibbl – Native Android Bridge (Capacitor 6)
 * Provides real native functionality inside the offline Android APK:
 *   • Biometric (Fingerprint / Face) + 4-digit PIN App Lock
 *   • Native scheduled EMI alarm notifications (works when app is closed)
 *   • Native file save & Android Share Sheet (Excel, CSV, Reports, Backups)
 *   • Hardware Back Button navigation (immediate binding, all overlays/views)
 *   • StatusBar theme sync, Haptics & SplashScreen control
 * Gracefully degrades to web APIs when running in a standard browser/PWA.
 */
const NativeBridge = (() => {
    const NOTIF_CHANNEL_ID = 'fibbl-reminders';
    const PIN_HASH_KEY = 'appLockPinHash';
    const PIN_SALT_KEY = 'appLockPinSalt';
    const LOCK_ENABLED_KEY = 'appLockEnabled';
    const BIOMETRIC_ENABLED_KEY = 'appLockBiometric';
    const AUTO_LOCK_MS = 30 * 1000;

    let pinBuffer = '';
    let pinMode = 'unlock'; // 'unlock' | 'setup-1' | 'setup-2' | 'disable'
    let tempFirstPin = '';
    let autoEnableBioAfterPin = false;
    let isLocked = false;
    let lastBackgroundAt = 0;
    let lastBackPressAt = 0;
    let biometricAvailable = false;
    let biometricStatusReason = '';
    let lastNotifError = '';
    let initialized = false;
    let nativeListenersBound = false;
    let lockPromptActive = false;

    function getCap() {
        return typeof window !== 'undefined' ? window.Capacitor : null;
    }

    function isNative() {
        const cap = getCap();
        try {
            if (cap && typeof cap.isNativePlatform === 'function') {
                return Boolean(cap.isNativePlatform());
            }
            return Boolean(cap && typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'web');
        } catch (_e) {
            return false;
        }
    }

    function getPlugin(name) {
        const cap = getCap();
        if (!cap) return null;
        if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
        return null;
    }

    // ── Haptics ──────────────────────────────────────────────

    async function hapticLight() {
        const Haptics = getPlugin('Haptics');
        if (Haptics && isNative()) {
            try { await Haptics.impact({ style: 'LIGHT' }); return; } catch (_e) {}
        }
        if (navigator.vibrate) try { navigator.vibrate(14); } catch (_e) {}
    }

    async function hapticSuccess() {
        const Haptics = getPlugin('Haptics');
        if (Haptics && isNative()) {
            try { await Haptics.notification({ type: 'SUCCESS' }); return; } catch (_e) {}
        }
        if (navigator.vibrate) try { navigator.vibrate([18, 40, 24]); } catch (_e) {}
    }

    async function hapticError() {
        const Haptics = getPlugin('Haptics');
        if (Haptics && isNative()) {
            try { await Haptics.notification({ type: 'ERROR' }); return; } catch (_e) {}
        }
        if (navigator.vibrate) try { navigator.vibrate([45, 40, 45]); } catch (_e) {}
    }

    // ── Status Bar & Splash ──────────────────────────────────

    async function syncStatusBar(isDark) {
        const StatusBar = getPlugin('StatusBar');
        if (!StatusBar || !isNative()) return;
        try {
            await StatusBar.setOverlaysWebView({ overlay: false });
            await StatusBar.setBackgroundColor({ color: isDark ? '#0B1120' : '#FFFFFF' });
            await StatusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' });
        } catch (_e) {}
    }

    async function hideSplash() {
        const SplashScreen = getPlugin('SplashScreen');
        if (!SplashScreen || !isNative()) return;
        try { await SplashScreen.hide({ fadeOutDuration: 200 }); } catch (_e) {}
    }

    // ── Biometric & Salted SHA-256 PIN Hashing ───────────────

    async function checkBiometricAvailability() {
        const Bio = getPlugin('NativeBiometric');
        if (!isNative()) {
            biometricAvailable = false;
            biometricStatusReason = 'Available in the Fibbl Android app';
            return false;
        }
        if (!Bio) {
            biometricAvailable = false;
            biometricStatusReason = 'Biometric plugin not linked in this APK build';
            return false;
        }
        try {
            let res;
            try {
                res = await Bio.isAvailable({ useFallback: true });
            } catch (_optErr) {
                res = await Bio.isAvailable();
            }
            biometricAvailable = Boolean(res && res.isAvailable);
            if (!biometricAvailable) {
                biometricStatusReason = (res && res.errorCode)
                    ? ('Unavailable (' + res.errorCode + ') — check phone Fingerprint/Face settings')
                    : 'No fingerprint or face lock enrolled on phone';
            } else {
                biometricStatusReason = '';
            }
            return biometricAvailable;
        } catch (err) {
            biometricAvailable = false;
            biometricStatusReason = (err && err.message) ? String(err.message) : 'Biometric check failed';
            return false;
        }
    }

    function randomSalt() {
        const arr = new Uint8Array(16);
        if (window.crypto && window.crypto.getRandomValues) {
            window.crypto.getRandomValues(arr);
        } else {
            for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
        }
        return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    async function hashPin(pin, salt) {
        const input = salt + ':' + String(pin);
        if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
            const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
            return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        }
        let h = 5381;
        for (let i = 0; i < input.length; i++) {
            h = ((h << 5) + h) ^ input.charCodeAt(i);
        }
        return 'fb-' + (h >>> 0).toString(16);
    }

    async function isLockEnabled() {
        try {
            const enabled = await Repository.settings.get(LOCK_ENABLED_KEY);
            const hasHash = await Repository.settings.get(PIN_HASH_KEY);
            return enabled === true && Boolean(hasHash);
        } catch (_e) {
            return false;
        }
    }

    async function isBiometricEnabled() {
        try {
            const val = await Repository.settings.get(BIOMETRIC_ENABLED_KEY);
            return val !== false && biometricAvailable;
        } catch (_e) {
            return false;
        }
    }

    async function verifyBiometric(showErrors) {
        const Bio = getPlugin('NativeBiometric');
        if (!Bio || !isNative() || lockPromptActive) return false;
        if (!biometricAvailable) {
            await checkBiometricAvailability();
            if (!biometricAvailable) {
                if (showErrors && typeof App !== 'undefined') {
                    App.showToast(biometricStatusReason || 'Set up fingerprint/face in phone settings');
                }
                return false;
            }
        }
        lockPromptActive = true;
        try {
            await Bio.verifyIdentity({
                reason: 'Unlock Fibbl Cash Book',
                title: 'Unlock Fibbl',
                subtitle: 'Verify your identity to continue',
                description: 'Use Fingerprint, Face Unlock, or screen lock',
                useFallback: true,
                maxAttempts: 3
            });
            hapticSuccess();
            return true;
        } catch (err) {
            if (showErrors && err && err.message && !/cancel/i.test(String(err.message))) {
                if (typeof App !== 'undefined') App.showToast('Unlock failed: ' + err.message);
            }
            return false;
        } finally {
            lockPromptActive = false;
        }
    }

    // ── App Lock Overlay UI ──────────────────────────────────

    function updatePinDots(shake) {
        const dotsWrap = document.getElementById('pin-dots');
        if (!dotsWrap) return;
        const dots = dotsWrap.querySelectorAll('.pin-dot');
        dots.forEach((dot, idx) => {
            dot.classList.toggle('filled', idx < pinBuffer.length);
        });
        if (shake) {
            dotsWrap.classList.remove('pin-shake');
            void dotsWrap.offsetWidth;
            dotsWrap.classList.add('pin-shake');
        }
    }

    function setLockMessage(title, subtitle, errorMsg) {
        const t = document.getElementById('lock-title');
        const s = document.getElementById('lock-subtitle');
        const e = document.getElementById('lock-error');
        if (t && title !== undefined) t.textContent = title;
        if (s && subtitle !== undefined) s.textContent = subtitle;
        if (e) e.textContent = errorMsg || '';
    }

    async function showLockOverlay(mode, opts) {
        const overlay = document.getElementById('app-lock-screen');
        if (!overlay) return;

        pinMode = mode || 'unlock';
        pinBuffer = '';
        tempFirstPin = '';
        autoEnableBioAfterPin = Boolean(opts && opts.autoEnableBiometric);
        updatePinDots(false);

        const cancelBtn = document.getElementById('btn-lock-cancel');
        const bioBtn = document.getElementById('btn-lock-biometric');
        const canUseBio = pinMode === 'unlock' && (await isBiometricEnabled());

        if (cancelBtn) cancelBtn.classList.toggle('hidden', pinMode === 'unlock');
        if (bioBtn) bioBtn.classList.toggle('hidden', !canUseBio);

        if (pinMode === 'unlock') {
            isLocked = true;
            setLockMessage('Fibbl is Locked', canUseBio ? 'Enter PIN or tap Fingerprint' : 'Enter your 4-digit PIN to continue', '');
        } else if (pinMode === 'setup-1') {
            setLockMessage(
                'Set 4-Digit App PIN',
                autoEnableBioAfterPin ? 'Set a backup PIN for Fingerprint / Face Unlock' : 'Choose a private PIN to lock Fibbl',
                ''
            );
        } else if (pinMode === 'disable') {
            setLockMessage('Verify Current PIN', 'Enter your PIN to turn off App Lock', '');
        }

        overlay.classList.remove('hidden');

        if (canUseBio) {
            setTimeout(async () => {
                if (isLocked && pinMode === 'unlock') {
                    const ok = await verifyBiometric(false);
                    if (ok) unlockOverlay();
                }
            }, 300);
        }
    }

    function unlockOverlay() {
        const overlay = document.getElementById('app-lock-screen');
        if (overlay) overlay.classList.add('hidden');
        isLocked = false;
        pinBuffer = '';
        tempFirstPin = '';
        autoEnableBioAfterPin = false;
        updatePinDots(false);
    }

    async function handlePinComplete() {
        const entered = pinBuffer;
        pinBuffer = '';

        if (pinMode === 'setup-1') {
            tempFirstPin = entered;
            pinMode = 'setup-2';
            updatePinDots(false);
            setLockMessage('Confirm Your PIN', 'Re-enter the same 4-digit PIN', '');
            return;
        }

        if (pinMode === 'setup-2') {
            if (entered !== tempFirstPin) {
                hapticError();
                pinMode = 'setup-1';
                tempFirstPin = '';
                updatePinDots(true);
                setLockMessage('Set 4-Digit App PIN', 'PINs did not match — try again', 'PIN mismatch');
                return;
            }
            const enableBioToo = autoEnableBioAfterPin;
            const salt = randomSalt();
            const digest = await hashPin(entered, salt);
            await Repository.settings.set(PIN_SALT_KEY, salt);
            await Repository.settings.set(PIN_HASH_KEY, digest);
            await Repository.settings.set(LOCK_ENABLED_KEY, true);
            if (enableBioToo) {
                await Repository.settings.set(BIOMETRIC_ENABLED_KEY, true);
            }
            hapticSuccess();
            unlockOverlay();
            if (typeof SettingsManager !== 'undefined' && SettingsManager.refreshSecurityUI) {
                SettingsManager.refreshSecurityUI();
            }
            if (typeof App !== 'undefined') {
                App.showToast(enableBioToo ? 'PIN & Biometric Unlock enabled!' : 'App Lock enabled!');
            }
            return;
        }

        const storedHash = await Repository.settings.get(PIN_HASH_KEY);
        const storedSalt = await Repository.settings.get(PIN_SALT_KEY);
        const checkHash = await hashPin(entered, storedSalt || '');

        if (checkHash !== storedHash) {
            hapticError();
            updatePinDots(true);
            setLockMessage(undefined, undefined, 'Wrong PIN — please try again');
            return;
        }

        hapticSuccess();
        if (pinMode === 'disable') {
            await Repository.settings.set(LOCK_ENABLED_KEY, false);
            unlockOverlay();
            if (typeof SettingsManager !== 'undefined' && SettingsManager.refreshSecurityUI) {
                SettingsManager.refreshSecurityUI();
            }
            if (typeof App !== 'undefined') App.showToast('App Lock turned off');
            return;
        }

        unlockOverlay();
    }

    function bindLockUI() {
        const overlay = document.getElementById('app-lock-screen');
        if (!overlay) return;

        overlay.querySelectorAll('.pin-key[data-digit]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (pinBuffer.length >= 4) return;
                hapticLight();
                pinBuffer += btn.dataset.digit;
                updatePinDots(false);
                setLockMessage(undefined, undefined, '');
                if (pinBuffer.length === 4) {
                    setTimeout(handlePinComplete, 90);
                }
            });
        });

        const delBtn = document.getElementById('btn-pin-delete');
        if (delBtn) {
            delBtn.addEventListener('click', () => {
                if (!pinBuffer.length) return;
                hapticLight();
                pinBuffer = pinBuffer.slice(0, -1);
                updatePinDots(false);
            });
        }

        const bioBtn = document.getElementById('btn-lock-biometric');
        if (bioBtn) {
            bioBtn.addEventListener('click', async () => {
                const ok = await verifyBiometric(true);
                if (ok) unlockOverlay();
            });
        }

        const cancelBtn = document.getElementById('btn-lock-cancel');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                unlockOverlay();
                if (typeof SettingsManager !== 'undefined' && SettingsManager.refreshSecurityUI) {
                    SettingsManager.refreshSecurityUI();
                }
            });
        }
    }

    // ── Native Local Notifications (AlarmManager Scheduling) ─

    async function ensureNotificationChannel() {
        const LN = getPlugin('LocalNotifications');
        if (!LN || !isNative()) return;
        try {
            await LN.createChannel({
                id: NOTIF_CHANNEL_ID,
                name: 'EMI & Budget Reminders',
                description: 'Timely due date alerts, budget warnings, and savings milestones.',
                importance: 4,
                visibility: 1,
                vibration: true,
                lights: true,
                lightColor: '#059669'
            });
        } catch (e) {
            console.warn('Notification channel warning:', e);
        }
    }

    async function getNativeNotifPermission() {
        const LN = getPlugin('LocalNotifications');
        if (!LN || !isNative()) return null;
        try {
            const res = await LN.checkPermissions();
            const val = res && res.display;
            if (val === 'granted') return 'granted';
            if (val === 'denied') return 'denied';
            return 'default';
        } catch (e) {
            lastNotifError = (e && e.message) ? String(e.message) : 'Permission check error';
            return 'default';
        }
    }

    async function requestNativeNotifPermission() {
        const LN = getPlugin('LocalNotifications');
        if (!isNative()) return null;
        if (!LN) {
            lastNotifError = 'LocalNotifications plugin missing in APK';
            return 'error';
        }
        lastNotifError = '';
        try {
            // Check current status first
            let status = await LN.checkPermissions();
            if (!status || status.display !== 'granted') {
                status = await LN.requestPermissions();
            }
            if (status && status.display === 'granted') {
                await ensureNotificationChannel();
                return 'granted';
            }
            return (status && status.display === 'denied') ? 'denied' : 'default';
        } catch (e) {
            lastNotifError = (e && e.message) ? String(e.message) : 'Permission request failed';
            console.error('Native notification permission error:', e);
            return 'error';
        }
    }

    async function sendNativeNotification(title, body, opts) {
        const LN = getPlugin('LocalNotifications');
        if (!LN || !isNative()) return false;
        try {
            const perm = await getNativeNotifPermission();
            if (perm !== 'granted') return false;
            await ensureNotificationChannel();
            const id = Math.floor((Date.now() % 1900000000) + Math.random() * 1000);
            const notif = {
                id: id,
                title: String(title || 'Fibbl'),
                body: String(body || ''),
                channelId: NOTIF_CHANNEL_ID,
                schedule: { at: new Date(Date.now() + 800) },
                extra: { view: (opts && opts.actionView) || 'transactions' },
                smallIcon: 'ic_stat_fibbl',
                iconColor: '#059669'
            };
            try {
                await LN.schedule({ notifications: [notif] });
            } catch (_iconErr) {
                delete notif.smallIcon;
                await LN.schedule({ notifications: [notif] });
            }
            return true;
        } catch (e) {
            console.error('Native schedule error:', e);
            return false;
        }
    }

    async function scheduleNativeEmiReminders() {
        const LN = getPlugin('LocalNotifications');
        if (!LN || !isNative()) return;
        try {
            const perm = await getNativeNotifPermission();
            if (perm !== 'granted') return;
            await ensureNotificationChannel();

            const pending = await LN.getPending();
            const toCancel = ((pending && pending.notifications) || [])
                .filter(n => n.id >= 50000 && n.id < 60000)
                .map(n => ({ id: n.id }));
            if (toCancel.length > 0) {
                await LN.cancel({ notifications: toCancel });
            }

            const emis = await Repository.emis.getAll();
            const currency = (typeof App !== 'undefined' && App.getCurrency) ? App.getCurrency() : '₹';
            const now = new Date();
            const monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
            const toSchedule = [];

            for (let i = 0; i < emis.length; i++) {
                const emi = emis[i];
                if (emi.autoNotify === false) continue;
                if (emi.paidMonths >= emi.tenureMonths) continue;

                const dueDay = Math.min(31, Math.max(1, parseInt(emi.dueDay, 10) || 1));
                let targetMonth = now.getMonth();
                let targetYear = now.getFullYear();

                const daysInCurr = new Date(targetYear, targetMonth + 1, 0).getDate();
                let dueDate = new Date(targetYear, targetMonth, Math.min(dueDay, daysInCurr), 9, 0, 0);

                if (emi.lastPaidMonth === monthKey || dueDate.getTime() <= now.getTime() + 60000) {
                    targetMonth += 1;
                    if (targetMonth > 11) { targetMonth = 0; targetYear += 1; }
                    const daysInNext = new Date(targetYear, targetMonth + 1, 0).getDate();
                    dueDate = new Date(targetYear, targetMonth, Math.min(dueDay, daysInNext), 9, 0, 0);
                }

                const amtStr = currency + Number(emi.emiAmount || 0).toLocaleString('en-IN');
                const baseId = 50000 + ((emi.id || i) % 4000) * 2;

                toSchedule.push({
                    id: baseId,
                    title: 'EMI Due Today: ' + emi.name,
                    body: amtStr + ' payment is due today. Tap to mark paid in Fibbl.',
                    channelId: NOTIF_CHANNEL_ID,
                    schedule: { at: dueDate, allowWhileIdle: true },
                    extra: { view: 'emi' },
                    smallIcon: 'ic_stat_fibbl',
                    iconColor: '#059669'
                });

                const earlyDate = new Date(dueDate.getTime() - 3 * 24 * 60 * 60 * 1000);
                if (earlyDate.getTime() > now.getTime() + 60000) {
                    toSchedule.push({
                        id: baseId + 1,
                        title: 'Upcoming EMI in 3 days: ' + emi.name,
                        body: amtStr + ' is due on ' + dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + '.',
                        channelId: NOTIF_CHANNEL_ID,
                        schedule: { at: earlyDate, allowWhileIdle: true },
                        extra: { view: 'emi' },
                        smallIcon: 'ic_stat_fibbl',
                        iconColor: '#059669'
                    });
                }
            }

            if (toSchedule.length > 0) {
                await LN.schedule({ notifications: toSchedule });
            }
        } catch (e) {
            console.warn('EMI schedule warning:', e);
        }
    }

    // ── Native File Save & Android Share Sheet ───────────────

    function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const res = String(reader.result || '');
                const comma = res.indexOf(',');
                resolve(comma >= 0 ? res.slice(comma + 1) : res);
            };
            reader.onerror = () => reject(new Error('Failed to encode file'));
            reader.readAsDataURL(blob);
        });
    }

    async function saveOrShareFile(opts) {
        const Filesystem = getPlugin('Filesystem');
        const Share = getPlugin('Share');
        if (!isNative() || !Filesystem) return false;

        try {
            const filename = String(opts.filename || 'fibbl-export.dat').replace(/[^\w.\-() ]+/g, '_');
            const blob = opts.blob instanceof Blob
                ? opts.blob
                : new Blob([opts.content || ''], { type: opts.mimeType || 'application/octet-stream' });
            const base64Data = opts.base64 || await blobToBase64(blob);

            try {
                await Filesystem.writeFile({
                    path: 'Fibbl/' + filename,
                    data: base64Data,
                    directory: 'DOCUMENTS',
                    recursive: true
                });
            } catch (_docErr) {}

            const written = await Filesystem.writeFile({
                path: filename,
                data: base64Data,
                directory: 'CACHE',
                recursive: true
            });

            if (Share && written && written.uri) {
                await Share.share({
                    title: opts.title || filename,
                    text: 'Exported from Fibbl — Smart Cash Book',
                    files: [written.uri],
                    dialogTitle: 'Save or Share ' + filename
                });
            }

            hapticSuccess();
            return true;
        } catch (err) {
            console.warn('Native file share cancelled or failed:', err);
            if (err && /cancel/i.test(String(err.message || err))) return true;
            return false;
        }
    }

    async function shareAppText(title, text, url) {
        const Share = getPlugin('Share');
        if (isNative() && Share) {
            try {
                await Share.share({ title, text, url, dialogTitle: 'Share Fibbl' });
                return true;
            } catch (_e) {
                return true;
            }
        }
        return false;
    }

    // ── Hardware Back Button Handling ────────────────────────

    function closeTopmostOverlay() {
        const sidebar = document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('open')) {
            if (typeof App !== 'undefined' && App.closeSidebar) App.closeSidebar();
            return true;
        }

        const dialogIds = [
            'dialog-confirm',
            'dialog-conv-password',
            'dialog-conv-detail',
            'dialog-conv-mapping',
            'dialog-pro',
            'dialog-notifications',
            'dialog-quick-actions',
            'dialog-search',
            'dialog-filter',
            'dialog-date-picker',
            'dialog-date-range',
            'dialog-report',
            'dialog-categories',
            'dialog-budgets',
            'dialog-goal-form',
            'dialog-goal-contribute',
            'dialog-emi-form',
            'dialog-accounts',
            'dialog-account-form'
        ];

        for (let i = 0; i < dialogIds.length; i++) {
            const el = document.getElementById(dialogIds[i]);
            if (el && !el.classList.contains('hidden')) {
                el.classList.add('hidden');
                return true;
            }
        }

        // Handle full-screen transaction form view
        const txFormView = document.getElementById('view-transaction-form');
        if (txFormView && !txFormView.classList.contains('hidden')) {
            if (typeof TransactionForm !== 'undefined' && TransactionForm.hide) TransactionForm.hide();
            else if (typeof App !== 'undefined' && App.showTransactionView) App.showTransactionView();
            return true;
        }

        return false;
    }

    function handleBackPress() {
        const CapApp = getPlugin('App');
        if (isLocked) {
            if (CapApp && typeof CapApp.minimizeApp === 'function') CapApp.minimizeApp();
            return;
        }
        if (closeTopmostOverlay()) return;

        const mainView = document.getElementById('view-transactions');
        if (mainView && mainView.classList.contains('hidden')) {
            if (typeof App !== 'undefined' && App.navigateTo) App.navigateTo('transactions');
            return;
        }

        const now = Date.now();
        if (now - lastBackPressAt < 2000) {
            if (CapApp && typeof CapApp.exitApp === 'function') CapApp.exitApp();
        } else {
            lastBackPressAt = now;
            if (typeof App !== 'undefined' && App.showToast) {
                App.showToast('Press back again to exit');
            }
        }
    }

    function bindNativeAppEvents() {
        if (nativeListenersBound) return;
        nativeListenersBound = true;

        const CapApp = getPlugin('App');
        if (CapApp && isNative()) {
            try {
                CapApp.addListener('backButton', handleBackPress);
            } catch (e) {
                console.warn('Back button listener error:', e);
            }

            try {
                CapApp.addListener('appStateChange', async (state) => {
                    if (!state.isActive) {
                        lastBackgroundAt = Date.now();
                    } else if (lastBackgroundAt > 0 && (Date.now() - lastBackgroundAt) > AUTO_LOCK_MS) {
                        lastBackgroundAt = 0;
                        if (!isLocked && await isLockEnabled()) {
                            showLockOverlay('unlock');
                        }
                    }
                });
            } catch (_e) {}
        }

        document.addEventListener('visibilitychange', async () => {
            if (document.visibilityState === 'hidden') {
                lastBackgroundAt = Date.now();
            } else if (lastBackgroundAt > 0 && (Date.now() - lastBackgroundAt) > AUTO_LOCK_MS) {
                lastBackgroundAt = 0;
                if (!isLocked && await isLockEnabled()) {
                    showLockOverlay('unlock');
                }
            }
        });

        const LN = getPlugin('LocalNotifications');
        if (LN && isNative()) {
            try {
                LN.addListener('localNotificationActionPerformed', (event) => {
                    const view = event && event.notification && event.notification.extra && event.notification.extra.view;
                    if (view && typeof App !== 'undefined' && App.navigateTo) {
                        App.navigateTo(view);
                    }
                });
            } catch (_e) {}
        }
    }

    // Attach back button listener as early as possible on Android
    document.addEventListener('DOMContentLoaded', () => {
        if (isNative()) {
            bindNativeAppEvents();
        }
    });

    // ── Public Lifecycle ─────────────────────────────────────

    async function init() {
        if (initialized) return;
        initialized = true;

        bindNativeAppEvents();
        bindLockUI();
        await checkBiometricAvailability();

        if (isNative()) {
            document.documentElement.classList.add('is-native-android');
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            await syncStatusBar(isDark);
            setTimeout(scheduleNativeEmiReminders, 1500);
        }

        if (await isLockEnabled()) {
            await showLockOverlay('unlock');
        }

        await hideSplash();
    }

    return {
        init,
        isNative,
        isBiometricSupported: () => biometricAvailable,
        getBiometricReason: () => biometricStatusReason,
        getLastNotifError: () => lastNotifError,
        isLockEnabled,
        isBiometricEnabled,
        setBiometricEnabled: async (enabled) => {
            await Repository.settings.set(BIOMETRIC_ENABLED_KEY, Boolean(enabled));
        },
        verifyBiometricNow: () => verifyBiometric(true),
        openSetupPin: (opts) => showLockOverlay('setup-1', opts),
        openDisablePin: () => showLockOverlay('disable'),
        lockNow: async () => {
            if (await isLockEnabled()) await showLockOverlay('unlock');
            else if (typeof App !== 'undefined') App.showToast('Enable App Lock first');
        },
        syncStatusBar,
        hapticLight,
        hapticSuccess,
        hapticError,
        getNativeNotifPermission,
        requestNativeNotifPermission,
        sendNativeNotification,
        scheduleNativeEmiReminders,
        saveOrShareFile,
        shareAppText
    };
})();
