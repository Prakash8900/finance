/**
 * Fibbl – Fibbl Pro Plans & Monetization Readiness Manager
 *
 * Uses APP_CONFIG.MONETIZATION (config.js):
 * - When ENABLED is false (default before Play Store / payment setup), all features
 *   remain unlocked in preview mode and the Pro sheet transparently shows planned pricing.
 * - When ENABLED is true, enforces monthly free PDF statement conversion limits
 *   and connects to Google Play Digital Goods API (inside TWA) or a real configured payment link.
 */
const MonetizationManager = (() => {
    const STORAGE_PRO_KEY = 'fibbl_pro_active';
    let selectedPlanKey = 'yearly';

    function getCfg() {
        return (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.MONETIZATION)
            ? APP_CONFIG.MONETIZATION
            : { ENABLED: false, FREE_PDF_IMPORTS_PER_MONTH: 3, FREE_MAX_ACCOUNTS: 2, PAYMENT_LINK_URL: '', PLANS: {} };
    }

    function getCurrency() {
        return (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.CURRENCY_SYMBOL) ? APP_CONFIG.CURRENCY_SYMBOL : '₹';
    }

    function getMonthKey() {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }

    function getUsageKey() {
        return 'fibbl_stmt_imports_' + getMonthKey();
    }

    function getMonthlyUsage() {
        try {
            return parseInt(localStorage.getItem(getUsageKey()) || '0', 10) || 0;
        } catch (_e) {
            return 0;
        }
    }

    function recordPdfImport() {
        try {
            const next = getMonthlyUsage() + 1;
            localStorage.setItem(getUsageKey(), String(next));
        } catch (_e) {}
        updateQuotaUI();
    }

    function isProActive() {
        try {
            return localStorage.getItem(STORAGE_PRO_KEY) === 'true';
        } catch (_e) {
            return false;
        }
    }

    function isEnforced() {
        return Boolean(getCfg().ENABLED) && !isProActive();
    }

    function canImportStatement() {
        if (!isEnforced()) return true;
        const limit = parseInt(getCfg().FREE_PDF_IMPORTS_PER_MONTH, 10) || 3;
        return getMonthlyUsage() < limit;
    }

    function updateQuotaUI() {
        const cfg = getCfg();
        const limit = parseInt(cfg.FREE_PDF_IMPORTS_PER_MONTH, 10) || 3;
        const used = getMonthlyUsage();

        const bar = document.getElementById('conv-quota-bar');
        const txt = document.getElementById('conv-quota-text');
        const btn = document.getElementById('conv-quota-upgrade');
        if (bar && txt) {
            if (!cfg.ENABLED) {
                txt.textContent = 'Free Edition · All statement & Pro tools unlocked';
                if (btn) btn.textContent = 'Plans';
                bar.classList.remove('limit-hit');
            } else if (isProActive()) {
                txt.textContent = 'Fibbl Pro Active · Unlimited statement imports';
                if (btn) btn.textContent = 'Manage';
                bar.classList.remove('limit-hit');
            } else {
                const left = Math.max(0, limit - used);
                txt.textContent = left > 0
                    ? `Free plan: ${used} / ${limit} imports used this month`
                    : `Monthly free limit reached (${limit} / ${limit})`;
                if (btn) btn.textContent = 'Upgrade';
                bar.classList.toggle('limit-hit', left === 0);
            }
        }

        const settingsStatus = document.getElementById('settings-pro-status');
        if (settingsStatus) {
            if (isProActive()) {
                settingsStatus.textContent = 'Fibbl Pro active on this device';
            } else if (cfg.ENABLED) {
                settingsStatus.textContent = `Free plan (${used}/${limit} imports this month) · Upgrade`;
            } else {
                settingsStatus.textContent = 'All features unlocked · View Pro plans';
            }
        }
    }

    function renderPlans() {
        const wrap = document.getElementById('pro-plans-grid');
        if (!wrap) return;
        const cfg = getCfg();
        const plans = cfg.PLANS || {};
        const cur = getCurrency();
        const keys = ['monthly', 'yearly', 'lifetime'].filter(k => Boolean(plans[k]));

        wrap.innerHTML = keys.map(key => {
            const p = plans[key];
            const active = key === selectedPlanKey;
            const badgeHtml = p.badge ? `<span class="pro-plan-badge">${esc(p.badge)}</span>` : '';
            return `<button type="button" class="pro-plan-card ${active ? 'selected' : ''}" data-plan="${esc(key)}">
                ${badgeHtml}
                <div class="pro-plan-name">${esc(p.label)}</div>
                <div class="pro-plan-price tabular">${esc(cur)}${Number(p.price || 0).toLocaleString('en-IN')}</div>
                <div class="pro-plan-period">${esc(p.period || '')}</div>
            </button>`;
        }).join('');

        wrap.querySelectorAll('.pro-plan-card').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedPlanKey = btn.dataset.plan;
                renderPlans();
                updateCtaState();
            });
        });
        updateCtaState();
    }

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function updateCtaState() {
        const cfg = getCfg();
        const ctaBtn = document.getElementById('btn-pro-action');
        const extLink = document.getElementById('btn-pro-external');
        const noteEl = document.getElementById('pro-billing-note');
        const plan = (cfg.PLANS || {})[selectedPlanKey];
        const cur = getCurrency();
        const label = plan ? `${plan.label} (${cur}${plan.price})` : 'Pro';

        const hasPaymentLink = Boolean(cfg.PAYMENT_LINK_URL && cfg.PAYMENT_LINK_URL.trim());
        const hasDigitalGoods = typeof window.getDigitalGoodsService === 'function';

        if (!cfg.ENABLED) {
            if (ctaBtn) {
                ctaBtn.textContent = `Continue Free · ${label}`;
                ctaBtn.classList.remove('hidden');
            }
            if (extLink) extLink.classList.add('hidden');
            if (noteEl) {
                noteEl.textContent = 'All features are currently unlocked free for everyone. Live payments turn on automatically when you add your Play Store Billing SKU or Razorpay PAYMENT_LINK_URL in config.js.';
            }
            return;
        }

        if (isProActive()) {
            if (ctaBtn) {
                ctaBtn.textContent = 'Fibbl Pro Active';
                ctaBtn.classList.remove('hidden');
            }
            if (extLink) extLink.classList.add('hidden');
            if (noteEl) noteEl.textContent = 'Thank you for supporting Fibbl!';
            return;
        }

        if (hasDigitalGoods) {
            if (ctaBtn) {
                ctaBtn.textContent = `Continue with Play Store · ${label}`;
                ctaBtn.classList.remove('hidden');
            }
            if (extLink) extLink.classList.add('hidden');
            if (noteEl) noteEl.textContent = 'Processed securely by Google Play Billing.';
        } else if (hasPaymentLink) {
            if (ctaBtn) ctaBtn.classList.add('hidden');
            if (extLink) {
                extLink.href = cfg.PAYMENT_LINK_URL;
                extLink.textContent = `Unlock ${label}`;
                extLink.classList.remove('hidden');
            }
            if (noteEl) noteEl.textContent = 'Opens your secure checkout page in a new tab.';
        } else {
            if (ctaBtn) {
                ctaBtn.textContent = `Selected: ${label}`;
                ctaBtn.classList.remove('hidden');
            }
            if (extLink) extLink.classList.add('hidden');
            if (noteEl) noteEl.textContent = 'Connect Google Play Billing or add PAYMENT_LINK_URL in config.js to accept live payments.';
        }
    }

    async function handleAction() {
        const cfg = getCfg();
        if (!cfg.ENABLED || isProActive()) {
            hideProSheet();
            return;
        }
        const plan = (cfg.PLANS || {})[selectedPlanKey];
        if (!plan) return;

        // Real Google Play Digital Goods API hook (active when wrapped as Play Store TWA)
        if (typeof window.getDigitalGoodsService === 'function') {
            try {
                const service = await window.getDigitalGoodsService('https://play.google.com/billing');
                const details = await service.getDetails([plan.id]);
                if (!details || details.length === 0) {
                    App.showToast('Configure product ' + plan.id + ' in Play Console.');
                    return;
                }
                const request = new PaymentRequest(
                    [{ supportedMethods: 'https://play.google.com/billing', data: { sku: plan.id } }],
                    { total: { label: 'Fibbl Pro ' + plan.label, amount: { currency: 'INR', value: String(plan.price) } } }
                );
                const response = await request.show();
                await response.complete('success');
                localStorage.setItem(STORAGE_PRO_KEY, 'true');
                updateQuotaUI();
                hideProSheet();
                App.showToast('Welcome to Fibbl Pro!');
                return;
            } catch (err) {
                App.showToast((err && err.message) || 'Play Billing cancelled.');
                return;
            }
        }

        App.showToast('Add Play Billing or payment link in config.js to accept live payments.');
    }

    function showProSheet() {
        renderPlans();
        const dlg = document.getElementById('dialog-pro');
        if (dlg) dlg.classList.remove('hidden');
    }

    function hideProSheet() {
        const dlg = document.getElementById('dialog-pro');
        if (dlg) dlg.classList.add('hidden');
    }

    function init() {
        updateQuotaUI();

        const btnOpenSettings = document.getElementById('btn-open-pro');
        if (btnOpenSettings) btnOpenSettings.addEventListener('click', showProSheet);

        const btnQuota = document.getElementById('conv-quota-upgrade');
        if (btnQuota) btnQuota.addEventListener('click', showProSheet);

        const btnClose = document.getElementById('btn-pro-close');
        if (btnClose) btnClose.addEventListener('click', hideProSheet);

        const btnAction = document.getElementById('btn-pro-action');
        if (btnAction) btnAction.addEventListener('click', handleAction);

        const overlay = document.getElementById('dialog-pro');
        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) hideProSheet();
            });
        }
    }

    return {
        init,
        showProSheet,
        hideProSheet,
        isProActive,
        isEnforced,
        canImportStatement,
        recordPdfImport,
        updateQuotaUI
    };
})();
