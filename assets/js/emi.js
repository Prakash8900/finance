/**
 * Fibbl – EMI & Recurring Bills Tracker + Interactive EMI Calculator
 */
const EMIManager = (() => {
    let activeTab = 'tracker'; // tracker | calculator
    let editingEmiId = null;
    let tenureUnit = 'months'; // months | years

    function esc(str) {
        var d = document.createElement('div');
        d.textContent = str === null || str === undefined ? '' : String(str);
        return d.innerHTML;
    }

    function fmt(n) {
        return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }

    function calcEmiFormula(principal, annualRate, months) {
        principal = parseFloat(principal) || 0;
        annualRate = parseFloat(annualRate) || 0;
        months = parseInt(months, 10) || 1;
        if (principal <= 0) return 0;
        if (annualRate <= 0) return Math.round(principal / months);
        var r = annualRate / 12 / 100;
        var pow = Math.pow(1 + r, months);
        return Math.round((principal * r * pow) / (pow - 1));
    }

    function getMonthKey() {
        var now = new Date();
        return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    }

    function getDueStatus(emi) {
        if (emi.paidMonths >= emi.tenureMonths) {
            return { label: 'Completed', cls: 'status-paid', diff: 999 };
        }
        var monthKey = getMonthKey();
        if (emi.lastPaidMonth === monthKey) {
            return { label: 'Paid this month', cls: 'status-paid', diff: 999 };
        }
        var now = new Date();
        var daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        var dueDay = Math.min(Math.max(parseInt(emi.dueDay, 10) || 1, 1), daysInMonth);
        var diff = dueDay - now.getDate();
        if (diff < 0) return { label: Math.abs(diff) + 'd overdue', cls: 'status-overdue', diff: diff };
        if (diff === 0) return { label: 'Due today', cls: 'status-due', diff: 0 };
        if (diff <= 5) return { label: 'Due in ' + diff + 'd', cls: 'status-due', diff: diff };
        return { label: 'Due on ' + dueDay + 'th', cls: 'status-upcoming', diff: diff };
    }

    function ordinal(n) {
        var num = parseInt(n, 10) || 1;
        var s = ['th', 'st', 'nd', 'rd'];
        var v = num % 100;
        return num + (s[(v - 20) % 10] || s[v] || s[0]);
    }

    async function render() {
        var emis = await Repository.emis.getAll();
        var currency = App.getCurrency();
        var monthKey = getMonthKey();

        var monthlyTotal = 0;
        var remainingTotal = 0;
        var paidThisMonth = 0;
        var nextDueText = 'None';
        var minDiff = 9999;

        for (var i = 0; i < emis.length; i++) {
            var e = emis[i];
            var isComplete = e.paidMonths >= e.tenureMonths;
            var remMonths = Math.max(0, e.tenureMonths - e.paidMonths);
            if (!isComplete) {
                monthlyTotal += parseFloat(e.emiAmount) || 0;
                remainingTotal += remMonths * (parseFloat(e.emiAmount) || 0);
            }
            if (e.lastPaidMonth === monthKey) {
                paidThisMonth += parseFloat(e.emiAmount) || 0;
            }
            var st = getDueStatus(e);
            if (st.diff < minDiff) {
                minDiff = st.diff;
                nextDueText = st.label;
            }
        }

        var elMonthly = document.getElementById('emi-stat-monthly');
        var elRemaining = document.getElementById('emi-stat-remaining');
        var elPaid = document.getElementById('emi-stat-paid');
        var elNext = document.getElementById('emi-stat-next');

        if (elMonthly) elMonthly.textContent = currency + ' ' + fmt(monthlyTotal);
        if (elRemaining) elRemaining.textContent = currency + ' ' + fmt(remainingTotal);
        if (elPaid) elPaid.textContent = currency + ' ' + fmt(paidThisMonth);
        if (elNext) elNext.textContent = nextDueText;

        var list = document.getElementById('emi-list');
        if (!list) return;

        if (emis.length === 0) {
            list.innerHTML = '<div class="empty-state-card">' +
                '<div class="empty-icon-circle accent">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>' +
                '</div>' +
                '<div class="empty-title">No EMIs or recurring bills</div>' +
                '<div class="empty-sub">Track home loans, vehicle EMIs, SIPs, or rent to get timely reminders before every due date.</div>' +
                '<div class="empty-actions">' +
                    '<button type="button" class="btn-primary" id="btn-empty-add-emi">Add EMI</button>' +
                    '<button type="button" class="btn-outline-sm" id="btn-empty-calc-emi">Open Calculator</button>' +
                '</div></div>';
            var b1 = document.getElementById('btn-empty-add-emi');
            var b2 = document.getElementById('btn-empty-calc-emi');
            if (b1) b1.addEventListener('click', function() { showEmiForm(); });
            if (b2) b2.addEventListener('click', function() { switchTab('calculator'); });
            return;
        }

        // Sort: overdue/due soon first, then completed
        emis.sort(function(a, b) {
            return getDueStatus(a).diff - getDueStatus(b).diff;
        });

        var html = '';
        for (var j = 0; j < emis.length; j++) {
            var emi = emis[j];
            var st2 = getDueStatus(emi);
            var isPaidMonth = emi.lastPaidMonth === monthKey;
            var isDone = emi.paidMonths >= emi.tenureMonths;
            var pct = emi.tenureMonths > 0 ? Math.min(100, Math.round((emi.paidMonths / emi.tenureMonths) * 100)) : 0;
            var remCount = Math.max(0, emi.tenureMonths - emi.paidMonths);
            var remAmt = remCount * (parseFloat(emi.emiAmount) || 0);

            html += '<article class="emi-card" data-id="' + emi.id + '">' +
                '<div class="emi-card-top">' +
                    '<div>' +
                        '<div class="emi-name">' + esc(emi.name) + '</div>' +
                        '<div class="emi-meta">' +
                            esc(emi.lender || 'Loan / Bill') + ' · ' +
                            ordinal(emi.dueDay) + ' monthly' +
                            (emi.interestRate > 0 ? ' · ' + emi.interestRate + '% p.a.' : '') +
                        '</div>' +
                    '</div>' +
                    '<div class="emi-card-right">' +
                        '<div class="emi-amount tabular">' + currency + ' ' + fmt(emi.emiAmount) + '</div>' +
                        '<div class="emi-status-text ' + st2.cls + '">' + esc(st2.label) + '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="emi-progress-meta">' +
                    '<span>' + emi.paidMonths + ' of ' + emi.tenureMonths + ' paid (' + pct + '%)</span>' +
                    '<span class="tabular">Remaining: ' + currency + ' ' + fmt(remAmt) + '</span>' +
                '</div>' +
                '<div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + pct + '%;background:' + (isDone ? '#059669' : '#0B2545') + '"></div></div>' +
                '<div class="emi-actions">' +
                    (isDone
                        ? '<span class="emi-done-note">Loan fully paid</span>'
                        : (isPaidMonth
                            ? '<button type="button" class="btn-outline-sm" disabled>Paid for this month</button>'
                            : '<button type="button" class="btn-soft-emerald emi-pay-btn" data-id="' + emi.id + '">Pay Now</button>')) +
                    '<button type="button" class="btn-outline-sm emi-edit-btn" data-id="' + emi.id + '">Edit</button>' +
                '</div>' +
            '</article>';
        }

        list.innerHTML = html;

        list.querySelectorAll('.emi-pay-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { payEmi(parseInt(btn.dataset.id, 10)); });
        });
        list.querySelectorAll('.emi-edit-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { showEmiForm(parseInt(btn.dataset.id, 10)); });
        });
    }

    async function payEmi(id) {
        var emi = await Repository.emis.getById(id);
        if (!emi) return;
        var monthKey = getMonthKey();
        var currency = App.getCurrency();
        App.showConfirm(
            'Mark "' + emi.name + '" (' + currency + ' ' + fmt(emi.emiAmount) + ') as paid and record as Cash Out?',
            async function() {
                emi.paidMonths = Math.min(emi.tenureMonths, (emi.paidMonths || 0) + 1);
                emi.lastPaidMonth = monthKey;
                await Repository.emis.update(emi);

                var now = new Date();
                var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
                var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

                if (App.getCurrentAccountId()) {
                    await Repository.transactions.create({
                        accountId: App.getCurrentAccountId(),
                        type: 'cashOut',
                        amount: parseFloat(emi.emiAmount) || 0,
                        description: 'EMI: ' + emi.name + (emi.lender ? ' (' + emi.lender + ')' : ''),
                        category: 'EMI / Loan',
                        date: dateStr,
                        time: timeStr
                    });
                }

                await NotificationCenter.push({
                    key: 'emi-paid-' + emi.id + '-' + monthKey,
                    title: 'EMI Paid: ' + emi.name,
                    message: currency + ' ' + fmt(emi.emiAmount) + ' recorded in Cash Book (' + emi.paidMonths + '/' + emi.tenureMonths + ' completed).',
                    type: 'emi',
                    severity: 'success',
                    actionView: 'emi'
                });

                TransactionList.render();
                await render();
                App.showToast('EMI marked paid & logged');
            }
        );
    }

    async function showEmiForm(id, prefill) {
        editingEmiId = id || null;
        document.getElementById('emi-form-title').textContent = editingEmiId ? 'Edit EMI / Bill' : 'Add EMI / Bill';
        document.getElementById('btn-emi-delete').classList.toggle('hidden', !editingEmiId);

        if (editingEmiId) {
            var e = await Repository.emis.getById(editingEmiId);
            if (!e) return;
            document.getElementById('emi-name-input').value = e.name || '';
            document.getElementById('emi-lender-input').value = e.lender || '';
            document.getElementById('emi-principal-input').value = e.principal || '';
            document.getElementById('emi-rate-input').value = e.interestRate || '';
            document.getElementById('emi-tenure-input').value = e.tenureMonths || 12;
            document.getElementById('emi-amount-input').value = e.emiAmount || '';
            document.getElementById('emi-dueday-input').value = e.dueDay || 5;
            document.getElementById('emi-paid-input').value = e.paidMonths || 0;
            document.getElementById('emi-notify-input').checked = e.autoNotify !== false;
        } else {
            document.getElementById('emi-name-input').value = prefill && prefill.name ? prefill.name : '';
            document.getElementById('emi-lender-input').value = '';
            document.getElementById('emi-principal-input').value = prefill && prefill.principal ? prefill.principal : '';
            document.getElementById('emi-rate-input').value = prefill && prefill.rate !== undefined ? prefill.rate : '';
            document.getElementById('emi-tenure-input').value = prefill && prefill.months ? prefill.months : 12;
            document.getElementById('emi-amount-input').value = prefill && prefill.emi ? prefill.emi : '';
            document.getElementById('emi-dueday-input').value = 5;
            document.getElementById('emi-paid-input').value = 0;
            document.getElementById('emi-notify-input').checked = true;
        }

        document.getElementById('dialog-emi-form').classList.remove('hidden');
        setTimeout(function() { document.getElementById('emi-name-input').focus(); }, 120);
    }

    function hideEmiForm() {
        document.getElementById('dialog-emi-form').classList.add('hidden');
        editingEmiId = null;
    }

    async function saveEmi() {
        var name = document.getElementById('emi-name-input').value.trim();
        var lender = document.getElementById('emi-lender-input').value.trim();
        var principal = parseFloat(document.getElementById('emi-principal-input').value) || 0;
        var rate = parseFloat(document.getElementById('emi-rate-input').value) || 0;
        var tenure = parseInt(document.getElementById('emi-tenure-input').value, 10) || 12;
        var emiAmt = parseFloat(document.getElementById('emi-amount-input').value) || 0;
        var dueDay = Math.min(31, Math.max(1, parseInt(document.getElementById('emi-dueday-input').value, 10) || 5));
        var paidMonths = Math.max(0, parseInt(document.getElementById('emi-paid-input').value, 10) || 0);
        var autoNotify = document.getElementById('emi-notify-input').checked;

        if (!name) { App.showToast('Enter EMI or bill name'); return; }
        if (emiAmt <= 0 && principal > 0) {
            emiAmt = calcEmiFormula(principal, rate, tenure);
        }
        if (emiAmt <= 0) { App.showToast('Enter monthly EMI amount'); return; }

        if (editingEmiId) {
            var existing = await Repository.emis.getById(editingEmiId);
            if (existing) {
                existing.name = name;
                existing.lender = lender;
                existing.principal = principal;
                existing.interestRate = rate;
                existing.tenureMonths = tenure;
                existing.emiAmount = emiAmt;
                existing.dueDay = dueDay;
                existing.paidMonths = paidMonths;
                existing.autoNotify = autoNotify;
                await Repository.emis.update(existing);
                App.showToast('EMI updated');
            }
        } else {
            await Repository.emis.create({
                name: name,
                lender: lender,
                principal: principal,
                interestRate: rate,
                tenureMonths: tenure,
                emiAmount: emiAmt,
                dueDay: dueDay,
                paidMonths: paidMonths,
                autoNotify: autoNotify
            });
            App.showToast('EMI added');
        }

        hideEmiForm();
        await render();
        NotificationCenter.runChecks();
        if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
            NativeBridge.scheduleNativeEmiReminders();
        }
    }

    function deleteEmi() {
        if (!editingEmiId) return;
        var idToDelete = editingEmiId;
        App.showConfirm('Delete this EMI tracker?', async function() {
            await Repository.emis.remove(idToDelete);
            hideEmiForm();
            await render();
            if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
                NativeBridge.scheduleNativeEmiReminders();
            }
            App.showToast('EMI deleted');
        });
    }

    function switchTab(tab) {
        activeTab = tab;
        document.querySelectorAll('.emi-tab-btn').forEach(function(b) {
            b.classList.toggle('active', b.dataset.tab === tab);
        });
        document.getElementById('emi-panel-tracker').classList.toggle('hidden', tab !== 'tracker');
        document.getElementById('emi-panel-calculator').classList.toggle('hidden', tab !== 'calculator');
        if (tab === 'calculator') updateCalculator();
    }

    // ── Interactive Calculator ───────────────────────────────

    function updateCalculator() {
        var principal = parseFloat(document.getElementById('calc-principal').value) || 0;
        var rate = parseFloat(document.getElementById('calc-rate').value) || 0;
        var rawTenure = parseFloat(document.getElementById('calc-tenure').value) || 1;
        var months = tenureUnit === 'years' ? Math.round(rawTenure * 12) : Math.round(rawTenure);
        months = Math.max(1, months);

        var emi = calcEmiFormula(principal, rate, months);
        var totalPay = emi * months;
        var totalInterest = Math.max(0, totalPay - principal);
        var currency = App.getCurrency();

        document.getElementById('calc-monthly-emi').textContent = currency + ' ' + fmt(emi);
        document.getElementById('calc-total-interest').textContent = currency + ' ' + fmt(totalInterest);
        document.getElementById('calc-total-payment').textContent = currency + ' ' + fmt(totalPay);
        document.getElementById('calc-principal-disp').textContent = currency + ' ' + fmt(principal);
        document.getElementById('calc-tenure-label').textContent = months + ' months' + (tenureUnit === 'years' ? ' (' + rawTenure + ' yr)' : '');

        // Update SVG Donut
        var circ = 2 * Math.PI * 52;
        var principalRatio = totalPay > 0 ? principal / totalPay : 1;
        var interestRatio = 1 - principalRatio;
        var pArc = principalRatio * circ;
        var iArc = interestRatio * circ;

        var pCircle = document.getElementById('calc-donut-principal');
        var iCircle = document.getElementById('calc-donut-interest');
        if (pCircle && iCircle) {
            pCircle.setAttribute('stroke-dasharray', pArc.toFixed(1) + ' ' + circ.toFixed(1));
            iCircle.setAttribute('stroke-dasharray', iArc.toFixed(1) + ' ' + circ.toFixed(1));
            iCircle.setAttribute('stroke-dashoffset', (-pArc).toFixed(1));
        }

        document.getElementById('calc-principal-pct').textContent = Math.round(principalRatio * 100) + '%';
        document.getElementById('calc-interest-pct').textContent = Math.round(interestRatio * 100) + '%';

        // Amortization preview (first 12 months or yearly summary)
        var tbody = document.getElementById('calc-schedule-body');
        if (tbody) {
            var bal = principal;
            var r = rate / 12 / 100;
            var rows = '';
            var maxShow = Math.min(months, 12);
            for (var m = 1; m <= maxShow; m++) {
                var intPart = rate > 0 ? bal * r : 0;
                var prinPart = Math.min(bal, Math.max(0, emi - intPart));
                bal = Math.max(0, bal - prinPart);
                rows += '<tr>' +
                    '<td>Month ' + m + '</td>' +
                    '<td class="text-right tabular">' + currency + ' ' + fmt(prinPart) + '</td>' +
                    '<td class="text-right tabular">' + currency + ' ' + fmt(intPart) + '</td>' +
                    '<td class="text-right tabular">' + currency + ' ' + fmt(bal) + '</td>' +
                '</tr>';
            }
            tbody.innerHTML = rows;
        }
    }

    function init() {
        document.querySelectorAll('.emi-tab-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { switchTab(btn.dataset.tab); });
        });

        var btnAdd = document.getElementById('btn-add-emi');
        if (btnAdd) btnAdd.addEventListener('click', function() { showEmiForm(); });

        var btnSave = document.getElementById('btn-emi-save');
        if (btnSave) btnSave.addEventListener('click', saveEmi);

        var btnCancel = document.getElementById('btn-emi-cancel');
        if (btnCancel) btnCancel.addEventListener('click', hideEmiForm);

        var btnDel = document.getElementById('btn-emi-delete');
        if (btnDel) btnDel.addEventListener('click', deleteEmi);

        var btnAutoCalc = document.getElementById('btn-emi-autocalc');
        if (btnAutoCalc) {
            btnAutoCalc.addEventListener('click', function() {
                var p = parseFloat(document.getElementById('emi-principal-input').value) || 0;
                var r = parseFloat(document.getElementById('emi-rate-input').value) || 0;
                var t = parseInt(document.getElementById('emi-tenure-input').value, 10) || 12;
                if (p <= 0) { App.showToast('Enter loan principal first'); return; }
                document.getElementById('emi-amount-input').value = calcEmiFormula(p, r, t);
            });
        }

        var overlay = document.getElementById('dialog-emi-form');
        if (overlay) overlay.addEventListener('click', function(e) { if (e.target === overlay) hideEmiForm(); });

        // Calculator inputs
        var pairs = [
            ['calc-principal', 'calc-principal-range'],
            ['calc-rate', 'calc-rate-range'],
            ['calc-tenure', 'calc-tenure-range']
        ];
        pairs.forEach(function(pair) {
            var num = document.getElementById(pair[0]);
            var rng = document.getElementById(pair[1]);
            if (num && rng) {
                num.addEventListener('input', function() {
                    rng.value = num.value;
                    updateCalculator();
                });
                rng.addEventListener('input', function() {
                    num.value = rng.value;
                    updateCalculator();
                });
            }
        });

        document.querySelectorAll('.calc-unit-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                var nextUnit = btn.dataset.unit;
                if (nextUnit === tenureUnit) return;
                var tInput = document.getElementById('calc-tenure');
                var tRange = document.getElementById('calc-tenure-range');
                var val = parseFloat(tInput.value) || 1;
                if (nextUnit === 'years') {
                    val = Math.max(1, Math.round(val / 12));
                    tRange.max = '30';
                } else {
                    val = Math.max(1, Math.round(val * 12));
                    tRange.max = '360';
                }
                tenureUnit = nextUnit;
                tInput.value = val;
                tRange.value = Math.min(val, parseInt(tRange.max, 10));
                document.querySelectorAll('.calc-unit-btn').forEach(function(b) {
                    b.classList.toggle('active', b === btn);
                });
                updateCalculator();
            });
        });

        var btnSaveFromCalc = document.getElementById('btn-calc-save-emi');
        if (btnSaveFromCalc) {
            btnSaveFromCalc.addEventListener('click', function() {
                var principal = parseFloat(document.getElementById('calc-principal').value) || 0;
                var rate = parseFloat(document.getElementById('calc-rate').value) || 0;
                var rawT = parseFloat(document.getElementById('calc-tenure').value) || 1;
                var months = tenureUnit === 'years' ? Math.round(rawT * 12) : Math.round(rawT);
                var emi = calcEmiFormula(principal, rate, months);
                showEmiForm(null, { name: 'New Loan EMI', principal: principal, rate: rate, months: months, emi: emi });
            });
        }
    }

    return {
        init: init,
        render: render,
        switchTab: switchTab,
        showEmiForm: showEmiForm
    };
})();
