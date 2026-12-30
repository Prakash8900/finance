/**
 * Fibbl – Mobile Notification Center & Smart Alerts Engine
 * Uses Service Worker showNotification() for real Android/iOS PWA notifications,
 * plus an in-app Notification Drawer with unread badges and one-tap alert setup.
 */
const NotificationCenter = (() => {
    let activeFilter = 'all'; // all | unread
    let audioCtx = null;

    function unlockAudio() {
        try {
            var AudioCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtor) return;
            if (!audioCtx) audioCtx = new AudioCtor();
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(function() {});
            }
        } catch (_e) {}
    }

    async function isSoundEnabled() {
        try {
            var val = await Repository.settings.get('notificationSound');
            // Default ON when never set
            return val !== false;
        } catch (_e) {
            return true;
        }
    }

    async function playChime(force) {
        try {
            if (!force) {
                var on = await isSoundEnabled();
                if (!on) return;
            }
            var AudioCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtor) return;
            if (!audioCtx) audioCtx = new AudioCtor();
            if (audioCtx.state === 'suspended') {
                await audioCtx.resume().catch(function() {});
            }
            var now = audioCtx.currentTime;
            var notes = [
                { freq: 880, start: 0, dur: 0.14, gain: 0.18 },
                { freq: 1174.66, start: 0.12, dur: 0.24, gain: 0.22 }
            ];
            notes.forEach(function(n) {
                var osc = audioCtx.createOscillator();
                var g = audioCtx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(n.freq, now + n.start);
                g.gain.setValueAtTime(0.0001, now + n.start);
                g.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
                osc.connect(g);
                g.connect(audioCtx.destination);
                osc.start(now + n.start);
                osc.stop(now + n.start + n.dur + 0.02);
            });
            if (navigator.vibrate) {
                navigator.vibrate([180, 80, 180]);
            }
        } catch (_e) {
            // Audio blocked until user gesture — ignore gracefully
        }
    }

    function esc(str) {
        var d = document.createElement('div');
        d.textContent = str === null || str === undefined ? '' : String(str);
        return d.innerHTML;
    }

    function formatRelTime(isoStr) {
        if (!isoStr) return '';
        var dt = new Date(isoStr);
        var diffMs = Date.now() - dt.getTime();
        var mins = Math.floor(diffMs / 60000);
        if (mins < 1) return 'Just now';
        if (mins < 60) return mins + 'm ago';
        var hrs = Math.floor(mins / 60);
        if (hrs < 24) return hrs + 'h ago';
        var days = Math.floor(hrs / 24);
        if (days < 7) return days + 'd ago';
        return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }

    function getIconSvg(type) {
        if (type === 'emi') {
            return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>';
        }
        if (type === 'saving') {
            return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1.1-1.8 2.5-1.8s2.5.8 2.5 1.8S13.4 11.3 12 11.3s-2.5.8-2.5 1.8 1.1 1.8 2.5 1.8 2.5-.8 2.5-1.8"/></svg>';
        }
        if (type === 'budget') {
            return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>';
        }
        if (type === 'alert') {
            return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
        }
        return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>';
    }

    let nativePermCache = null;

    function getPermissionState() {
        if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
            if (nativePermCache) return nativePermCache;
            NativeBridge.getNativeNotifPermission().then(function(state) {
                if (state && state !== nativePermCache) {
                    nativePermCache = state;
                    updatePermissionUI();
                }
            });
            return 'default';
        }
        if (!('Notification' in window)) return 'unsupported';
        return Notification.permission; // 'granted' | 'denied' | 'default'
    }

    /**
     * Send real OS/mobile notification via native Android LocalNotifications (APK)
     * or Service Worker (Android Chrome & iOS PWA).
     */
    async function fireMobileNotification(title, body, opts) {
        try {
            var enabled = await Repository.settings.get('browserAlerts');
            var force = opts && opts.force;
            if (!enabled && !force) return false;

            if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
                var nPerm = await NativeBridge.getNativeNotifPermission();
                nativePermCache = nPerm;
                if (nPerm !== 'granted') return false;
                var soundOnNative = await isSoundEnabled();
                if (soundOnNative) playChime(force);
                return await NativeBridge.sendNativeNotification(title, body, opts);
            }

            if (getPermissionState() !== 'granted') return false;

            var soundOn = await isSoundEnabled();
            var tag = (opts && opts.tag) || ('fibbl-' + Date.now());
            var view = (opts && opts.actionView) || 'transactions';
            var payload = {
                body: body,
                icon: 'assets/images/icon-192.png',
                badge: 'assets/images/icon-192.png',
                tag: tag,
                renotify: true,
                silent: !soundOn,
                vibrate: soundOn ? [220, 100, 220] : [80],
                data: { view: view }
            };

            if (soundOn) {
                playChime(force);
            }

            if ('serviceWorker' in navigator) {
                var reg = await navigator.serviceWorker.getRegistration();
                if (!reg) {
                    reg = await Promise.race([
                        navigator.serviceWorker.ready,
                        new Promise(function(_, reject) { setTimeout(function() { reject(new Error('sw-timeout')); }, 2000); })
                    ]);
                }
                if (reg && typeof reg.showNotification === 'function') {
                    payload.actions = [
                        { action: 'open', title: 'Open Fibbl' },
                        { action: 'dismiss', title: 'Dismiss' }
                    ];
                    await reg.showNotification(title, payload);
                    return true;
                }
            }

            // Fallback for desktop browsers without active SW
            new Notification(title, {
                body: body,
                icon: 'assets/images/icon-192.png',
                tag: tag,
                silent: !soundOn
            });
            return true;
        } catch (e) {
            // Try plain Notification fallback if SW actions unsupported on device
            try {
                if (getPermissionState() === 'granted' && 'serviceWorker' in navigator) {
                    var reg2 = await navigator.serviceWorker.getRegistration();
                    if (reg2 && reg2.showNotification) {
                        await reg2.showNotification(title, {
                            body: body,
                            icon: 'assets/images/icon-192.png',
                            data: { view: (opts && opts.actionView) || 'transactions' }
                        });
                        return true;
                    }
                }
            } catch (_err) {
                // Ignore in restricted iframe previews
            }
            return false;
        }
    }

    async function pushUnique(key, data) {
        var existing = await Repository.notifications.findByKey(key);
        if (existing) return false;
        await Repository.notifications.create({
            key: key,
            title: data.title,
            message: data.message,
            type: data.type || 'system',
            severity: data.severity || 'info',
            actionView: data.actionView || ''
        });
        await fireMobileNotification(data.title, data.message, { tag: key, actionView: data.actionView });
        return true;
    }

    async function push(data) {
        await Repository.notifications.create({
            key: data.key || '',
            title: data.title,
            message: data.message,
            type: data.type || 'system',
            severity: data.severity || 'info',
            actionView: data.actionView || ''
        });
        var delivered = await fireMobileNotification(data.title, data.message, {
            tag: data.key || ('fibbl-' + Date.now()),
            actionView: data.actionView,
            force: data.force === true
        });
        if (!delivered && (data.force === true || data.playSound !== false)) {
            playChime(data.force === true);
        }
        await updateBadge();
        var dialog = document.getElementById('dialog-notifications');
        if (dialog && !dialog.classList.contains('hidden')) {
            renderList();
        }
        return delivered;
    }

    async function runChecks() {
        try {
            var now = new Date();
            var monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
            var dayKey = monthKey + '-' + String(now.getDate()).padStart(2, '0');
            var currency = App.getCurrency ? App.getCurrency() : '₹';

            // 1. EMIs due soon / today / overdue
            var emis = await Repository.emis.getAll();
            for (var i = 0; i < emis.length; i++) {
                var emi = emis[i];
                if (!emi.autoNotify) continue;
                if (emi.paidMonths >= emi.tenureMonths) continue;
                if (emi.lastPaidMonth === monthKey) continue;

                var daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                var dueDay = Math.min(Math.max(parseInt(emi.dueDay, 10) || 1, 1), daysInMonth);
                var diffDays = dueDay - now.getDate();
                var amtStr = currency + Number(emi.emiAmount || 0).toLocaleString('en-IN');

                if (diffDays < 0) {
                    await pushUnique('emi-overdue-' + emi.id + '-' + monthKey, {
                        title: 'Overdue EMI: ' + emi.name,
                        message: amtStr + ' was due on day ' + dueDay + '. Tap to mark paid.',
                        type: 'emi',
                        severity: 'danger',
                        actionView: 'emi'
                    });
                } else if (diffDays === 0) {
                    await pushUnique('emi-today-' + emi.id + '-' + monthKey, {
                        title: 'EMI Due Today: ' + emi.name,
                        message: amtStr + ' payment is due today.',
                        type: 'emi',
                        severity: 'warning',
                        actionView: 'emi'
                    });
                } else if (diffDays <= 5) {
                    await pushUnique('emi-soon-' + emi.id + '-' + monthKey, {
                        title: 'Upcoming EMI: ' + emi.name,
                        message: amtStr + ' is due in ' + diffDays + (diffDays === 1 ? ' day.' : ' days.'),
                        type: 'emi',
                        severity: 'warning',
                        actionView: 'emi'
                    });
                }
            }

            // 2. Savings goal milestones
            var goals = await Repository.savingsGoals.getAll();
            for (var g = 0; g < goals.length; g++) {
                var goal = goals[g];
                if (!goal.targetAmount || goal.targetAmount <= 0) continue;
                var pct = (goal.currentAmount / goal.targetAmount) * 100;
                if (pct >= 100) {
                    await pushUnique('goal-100-' + goal.id, {
                        title: 'Goal Achieved: ' + goal.name,
                        message: 'Target of ' + currency + Number(goal.targetAmount).toLocaleString('en-IN') + ' completed!',
                        type: 'saving',
                        severity: 'success',
                        actionView: 'savings'
                    });
                } else if (pct >= 75) {
                    await pushUnique('goal-75-' + goal.id, {
                        title: '75% Milestone: ' + goal.name,
                        message: 'Almost there — ' + Math.round(pct) + '% saved.',
                        type: 'saving',
                        severity: 'success',
                        actionView: 'savings'
                    });
                } else if (pct >= 50) {
                    await pushUnique('goal-50-' + goal.id, {
                        title: 'Halfway There: ' + goal.name,
                        message: 'You reached 50% of your ' + goal.name + ' goal.',
                        type: 'saving',
                        severity: 'info',
                        actionView: 'savings'
                    });
                }
            }

            // 3. Monthly category budgets
            var budgets = await Repository.budgets.getAll();
            var allTxns = await Repository.transactions.getAll();
            var monthSpend = {};
            for (var t = 0; t < allTxns.length; t++) {
                var tx = allTxns[t];
                if (tx.type === 'cashOut' && tx.date && tx.date.indexOf(monthKey) === 0 && tx.category) {
                    monthSpend[tx.category] = (monthSpend[tx.category] || 0) + (parseFloat(tx.amount) || 0);
                }
            }
            for (var b = 0; b < budgets.length; b++) {
                var budget = budgets[b];
                var spent = monthSpend[budget.category] || 0;
                var ratio = budget.monthlyLimit > 0 ? spent / budget.monthlyLimit : 0;
                if (ratio >= 1) {
                    await pushUnique('budget-100-' + budget.category + '-' + monthKey, {
                        title: 'Budget Exceeded: ' + budget.category,
                        message: 'Spent ' + currency + Math.round(spent).toLocaleString('en-IN') + ' of ' + currency + Math.round(budget.monthlyLimit).toLocaleString('en-IN') + '.',
                        type: 'budget',
                        severity: 'danger',
                        actionView: 'analytics'
                    });
                } else if (ratio >= 0.8) {
                    await pushUnique('budget-80-' + budget.category + '-' + monthKey, {
                        title: 'Budget Warning: ' + budget.category,
                        message: Math.round(ratio * 100) + '% of monthly limit used.',
                        type: 'budget',
                        severity: 'warning',
                        actionView: 'analytics'
                    });
                }
            }

            // 4. Low account balance threshold
            var threshold = parseFloat(await Repository.settings.get('lowBalanceThreshold'));
            var currentAccId = App.getCurrentAccountId ? App.getCurrentAccountId() : null;
            if (currentAccId && !isNaN(threshold) && threshold > 0) {
                var accTxns = await Repository.transactions.getByAccount(currentAccId);
                if (accTxns.length > 0) {
                    var acc = await Repository.accounts.getById(currentAccId);
                    var bal = acc ? (acc.openingBalance || 0) : 0;
                    for (var k = 0; k < accTxns.length; k++) {
                        bal += accTxns[k].type === 'cashIn' ? accTxns[k].amount : -accTxns[k].amount;
                    }
                    if (bal < threshold) {
                        await pushUnique('low-bal-' + currentAccId + '-' + dayKey, {
                            title: 'Low Balance Alert',
                            message: (acc ? acc.name : 'Cash Book') + ' is at ' + currency + Math.round(bal).toLocaleString('en-IN') + ' (below ' + currency + Math.round(threshold).toLocaleString('en-IN') + ').',
                            type: 'alert',
                            severity: 'danger',
                            actionView: 'transactions'
                        });
                    }
                }
            }

            await updateBadge();
            updatePermissionUI();
        } catch (e) {
            console.error('Notification check error:', e);
        }
    }

    function updatePermissionUI() {
        var state = getPermissionState();
        var banner = document.getElementById('notif-perm-banner');
        var statusLbl = document.getElementById('settings-notif-status');
        if (banner) {
            banner.classList.toggle('hidden', state === 'granted');
            var msgEl = document.getElementById('notif-perm-text');
            var btnEl = document.getElementById('btn-enable-mobile-notif');
            if (state === 'denied') {
                if (msgEl) msgEl.textContent = 'Notifications are blocked in browser settings. Enable them to receive phone alerts.';
                if (btnEl) btnEl.classList.add('hidden');
            } else if (state === 'unsupported') {
                if (msgEl) msgEl.textContent = 'On iPhone, add Fibbl to Home Screen first to enable mobile notifications.';
                if (btnEl) btnEl.classList.add('hidden');
            } else {
                if (msgEl) msgEl.textContent = 'Turn on mobile notifications for EMI due dates, budgets, and savings milestones.';
                if (btnEl) btnEl.classList.remove('hidden');
            }
        }
        if (statusLbl) {
            if (state === 'granted') { statusLbl.textContent = 'Active on this device'; statusLbl.className = 'settings-item-sub emerald'; }
            else if (state === 'denied') { statusLbl.textContent = 'Blocked in browser settings'; statusLbl.className = 'settings-item-sub crimson'; }
            else if (state === 'unsupported') { statusLbl.textContent = 'Requires HTTPS / Home Screen app'; statusLbl.className = 'settings-item-sub'; }
            else { statusLbl.textContent = 'Tap toggle to enable phone alerts'; statusLbl.className = 'settings-item-sub'; }
        }
    }

    async function updateBadge() {
        var all = await Repository.notifications.getAll();
        var unread = 0;
        for (var i = 0; i < all.length; i++) {
            if (!all[i].read) unread++;
        }
        document.querySelectorAll('.notif-badge').forEach(function(badge) {
            if (unread > 0) {
                badge.textContent = unread > 99 ? '99+' : String(unread);
                badge.classList.remove('hidden');
            } else {
                badge.classList.add('hidden');
            }
        });
    }

    async function renderList() {
        updatePermissionUI();
        var listEl = document.getElementById('notif-list');
        if (!listEl) return;
        var all = await Repository.notifications.getAll();
        var filtered = activeFilter === 'unread' ? all.filter(function(n) { return !n.read; }) : all;

        if (filtered.length === 0) {
            listEl.innerHTML = '<div class="empty-state-compact">' +
                '<div class="empty-icon-circle">' + getIconSvg('system') + '</div>' +
                '<div class="empty-title">' + (activeFilter === 'unread' ? 'All caught up' : 'No notifications yet') + '</div>' +
                '<div class="empty-sub">EMI reminders, savings milestones, and budget alerts will appear here.</div>' +
                '</div>';
            return;
        }

        var html = '';
        for (var i = 0; i < filtered.length; i++) {
            var n = filtered[i];
            html += '<button type="button" class="notif-item ' + (n.read ? 'read' : 'unread') + ' severity-' + esc(n.severity) + '" data-id="' + n.id + '" data-view="' + esc(n.actionView || '') + '">' +
                '<div class="notif-icon-wrap">' + getIconSvg(n.type) + '</div>' +
                '<div class="notif-content">' +
                    '<div class="notif-row-top">' +
                        '<span class="notif-title">' + esc(n.title) + '</span>' +
                        '<span class="notif-time">' + formatRelTime(n.createdAt) + '</span>' +
                    '</div>' +
                    '<div class="notif-message">' + esc(n.message) + '</div>' +
                '</div>' +
                (n.read ? '' : '<span class="notif-unread-mark" aria-label="Unread"></span>') +
            '</button>';
        }
        listEl.innerHTML = html;

        listEl.querySelectorAll('.notif-item').forEach(function(item) {
            item.addEventListener('click', async function() {
                var id = parseInt(item.dataset.id, 10);
                var targetView = item.dataset.view;
                await Repository.notifications.markRead(id);
                await updateBadge();
                if (targetView && App.navigateTo) {
                    hide();
                    App.navigateTo(targetView);
                } else {
                    renderList();
                }
            });
        });
    }

    function show() {
        document.getElementById('dialog-notifications').classList.remove('hidden');
        renderList();
    }

    function hide() {
        document.getElementById('dialog-notifications').classList.add('hidden');
    }

    async function requestBrowserPermission() {
        if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
            var nPerm = await NativeBridge.requestNativeNotifPermission();
            nativePermCache = nPerm === 'granted' ? 'granted' : (nPerm === 'denied' ? 'denied' : 'default');
            if (nPerm === 'granted') {
                await Repository.settings.set('browserAlerts', true);
                updatePermissionUI();
                await NativeBridge.scheduleNativeEmiReminders();
                await fireMobileNotification('Fibbl Alerts Active', 'You will receive scheduled EMI due date & budget reminders even when the app is closed.', {
                    tag: 'fibbl-enabled',
                    actionView: 'emi',
                    force: true
                });
                App.showToast('Native Android reminders enabled!');
                return true;
            }
            await Repository.settings.set('browserAlerts', false);
            updatePermissionUI();
            if (nPerm === 'error') {
                var detail = NativeBridge.getLastNotifError ? NativeBridge.getLastNotifError() : '';
                App.showToast(detail ? ('Notification error: ' + detail) : 'Could not enable notifications');
            } else {
                App.showToast('Allow Notifications for Fibbl in Android App Settings');
            }
            return false;
        }
        if (!('Notification' in window)) {
            App.showToast('Add Fibbl to Home Screen to enable mobile alerts');
            updatePermissionUI();
            return false;
        }
        try {
            var perm = await Notification.requestPermission();
            if (perm === 'granted') {
                await Repository.settings.set('browserAlerts', true);
                updatePermissionUI();
                await fireMobileNotification('Fibbl Alerts Active', 'You will now receive EMI due dates, budget warnings & goal milestones.', {
                    tag: 'fibbl-enabled',
                    actionView: 'transactions',
                    force: true
                });
                App.showToast('Mobile notifications enabled!');
                return true;
            }
            await Repository.settings.set('browserAlerts', false);
            updatePermissionUI();
            App.showToast(perm === 'denied' ? 'Blocked in browser settings' : 'In-app alerts remain active');
            return false;
        } catch (e) {
            updatePermissionUI();
            return false;
        }
    }

    function init() {
        // Unlock Web Audio on first user interaction so mobile notification chime plays reliably
        ['pointerdown', 'touchstart', 'click'].forEach(function(evt) {
            document.addEventListener(evt, unlockAudio, { once: true, passive: true });
        });

        var btnOpen = document.getElementById('btn-notifications');
        if (btnOpen) btnOpen.addEventListener('click', show);

        var btnClose = document.getElementById('btn-notif-close');
        if (btnClose) btnClose.addEventListener('click', hide);

        var btnEnable = document.getElementById('btn-enable-mobile-notif');
        if (btnEnable) {
            btnEnable.addEventListener('click', async function() {
                var ok = await requestBrowserPermission();
                var sw = document.getElementById('toggle-browser-alerts');
                if (sw) sw.checked = ok;
                renderList();
            });
        }

        var overlay = document.getElementById('dialog-notifications');
        if (overlay) {
            overlay.addEventListener('click', function(e) {
                if (e.target === overlay) hide();
            });
        }

        document.querySelectorAll('.notif-filter-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                activeFilter = btn.dataset.nfilter;
                document.querySelectorAll('.notif-filter-btn').forEach(function(b) {
                    b.classList.toggle('active', b === btn);
                });
                renderList();
            });
        });

        var btnMarkAll = document.getElementById('btn-notif-mark-all');
        if (btnMarkAll) {
            btnMarkAll.addEventListener('click', async function() {
                await Repository.notifications.markAllRead();
                await updateBadge();
                renderList();
                App.showToast('All marked as read');
            });
        }

        var btnClear = document.getElementById('btn-notif-clear');
        if (btnClear) {
            btnClear.addEventListener('click', function() {
                App.showConfirm('Clear all notifications?', async function() {
                    await Repository.notifications.clear();
                    await updateBadge();
                    renderList();
                    App.showToast('Notifications cleared');
                });
            });
        }

        // Listen for notification clicks routed from Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', function(event) {
                if (event.data && event.data.type === 'OPEN_VIEW' && event.data.view) {
                    App.navigateTo(event.data.view);
                }
            });
        }

        // Re-check reminders whenever user returns to app on mobile
        document.addEventListener('visibilitychange', function() {
            if (document.visibilityState === 'visible') {
                runChecks();
            }
        });
    }

    return {
        init: init,
        show: show,
        hide: hide,
        push: push,
        fireMobileNotification: fireMobileNotification,
        runChecks: runChecks,
        updateBadge: updateBadge,
        updatePermissionUI: updatePermissionUI,
        getPermissionState: getPermissionState,
        requestBrowserPermission: requestBrowserPermission,
        playChime: playChime,
        isSoundEnabled: isSoundEnabled
    };
})();
