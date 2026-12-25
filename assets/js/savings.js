/**
 * Fibbl – Savings Goals Module
 * Create and track savings targets with animated progress rings,
 * quick deposits/withdrawals, and optional Cash Book transaction logging.
 */
const SavingsManager = (() => {
    let editingGoalId = null;
    let fundingGoalId = null;
    let fundingMode = 'deposit'; // deposit | withdraw

    const COLORS = ['#059669', '#0284C7', '#7C3AED', '#D97706', '#DC2626', '#0D9488'];

    function esc(str) {
        var d = document.createElement('div');
        d.textContent = str === null || str === undefined ? '' : String(str);
        return d.innerHTML;
    }

    function fmt(n) {
        return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }

    function calcDaysLeft(dateStr) {
        if (!dateStr) return null;
        var target = new Date(dateStr + 'T23:59:59');
        var diff = Math.ceil((target.getTime() - Date.now()) / 86400000);
        return diff;
    }

    function calcMonthlyNeeded(remaining, targetDate) {
        if (remaining <= 0) return 0;
        var days = calcDaysLeft(targetDate);
        if (days === null || days <= 0) return remaining;
        var months = Math.max(days / 30.4, 1);
        return Math.ceil(remaining / months);
    }

    async function render() {
        var goals = await Repository.savingsGoals.getAll();
        var currency = App.getCurrency();
        var totalSaved = 0;
        var totalTarget = 0;
        var totalMonthlyPlan = 0;

        for (var i = 0; i < goals.length; i++) {
            totalSaved += parseFloat(goals[i].currentAmount) || 0;
            totalTarget += parseFloat(goals[i].targetAmount) || 0;
            var rem = Math.max(0, (goals[i].targetAmount || 0) - (goals[i].currentAmount || 0));
            if (rem > 0 && goals[i].targetDate) {
                totalMonthlyPlan += calcMonthlyNeeded(rem, goals[i].targetDate);
            }
        }

        var overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

        var elSaved = document.getElementById('savings-total-saved');
        var elTarget = document.getElementById('savings-total-target');
        var elPct = document.getElementById('savings-overall-pct');
        var elCount = document.getElementById('savings-active-count');
        var elMonthly = document.getElementById('savings-monthly-plan');
        var elBar = document.getElementById('savings-overall-bar');

        if (elSaved) elSaved.textContent = currency + ' ' + fmt(totalSaved);
        if (elTarget) elTarget.textContent = currency + ' ' + fmt(totalTarget);
        if (elPct) elPct.textContent = overallPct + '%';
        if (elCount) elCount.textContent = String(goals.length);
        if (elMonthly) elMonthly.textContent = currency + ' ' + fmt(totalMonthlyPlan);
        if (elBar) elBar.style.width = overallPct + '%';

        var grid = document.getElementById('savings-goals-grid');
        if (!grid) return;

        if (goals.length === 0) {
            grid.innerHTML = '<div class="empty-state-card">' +
                '<div class="empty-icon-circle accent">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1.1-1.8 2.5-1.8s2.5.8 2.5 1.8S13.4 11.3 12 11.3s-2.5.8-2.5 1.8 1.1 1.8 2.5 1.8 2.5-.8 2.5-1.8"/></svg>' +
                '</div>' +
                '<div class="empty-title">No savings goals yet</div>' +
                '<div class="empty-sub">Create goals for an emergency fund, travel, bike, house deposit, or education and track every milestone.</div>' +
                '<button type="button" class="btn-primary" id="btn-empty-add-goal">Create First Goal</button>' +
                '</div>';
            var emptyBtn = document.getElementById('btn-empty-add-goal');
            if (emptyBtn) emptyBtn.addEventListener('click', function() { showGoalForm(); });
            return;
        }

        var html = '';
        var radius = 26;
        var circ = 2 * Math.PI * radius;

        for (var j = 0; j < goals.length; j++) {
            var g = goals[j];
            var target = parseFloat(g.targetAmount) || 1;
            var current = parseFloat(g.currentAmount) || 0;
            var pct = Math.min(100, Math.round((current / target) * 100));
            var remaining = Math.max(0, target - current);
            var offset = circ - (pct / 100) * circ;
            var color = g.color || COLORS[j % COLORS.length];
            var days = calcDaysLeft(g.targetDate);
            var monthlyNeed = g.targetDate ? calcMonthlyNeeded(remaining, g.targetDate) : 0;

            var metaParts = [esc(g.category || 'General')];
            if (pct >= 100) {
                metaParts.push('Completed');
            } else if (days !== null) {
                metaParts.push(days < 0 ? 'Past target date' : days + ' days left');
            }

            html += '<article class="goal-card" data-id="' + g.id + '">' +
                '<div class="goal-card-top">' +
                    '<div class="goal-ring-wrap">' +
                        '<svg class="goal-ring-svg" width="64" height="64" viewBox="0 0 64 64">' +
                            '<circle class="goal-ring-track" cx="32" cy="32" r="' + radius + '" fill="none" stroke-width="5"/>' +
                            '<circle class="goal-ring-fill" cx="32" cy="32" r="' + radius + '" fill="none" stroke="' + esc(color) + '" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
                        '</svg>' +
                        '<span class="goal-ring-pct">' + pct + '%</span>' +
                    '</div>' +
                    '<div class="goal-card-head">' +
                        '<div class="goal-name">' + esc(g.name) + '</div>' +
                        '<div class="goal-meta">' + metaParts.join(' · ') + '</div>' +
                    '</div>' +
                    '<button type="button" class="icon-btn-sm goal-edit-btn" data-id="' + g.id + '" aria-label="Edit goal">' +
                        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
                    '</button>' +
                '</div>' +
                '<div class="goal-amounts">' +
                    '<div><div class="stat-micro-label">Saved</div><div class="goal-saved-val tabular">' + currency + ' ' + fmt(current) + '</div></div>' +
                    '<div class="text-right"><div class="stat-micro-label">Target</div><div class="goal-target-val tabular">' + currency + ' ' + fmt(target) + '</div></div>' +
                '</div>' +
                '<div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + pct + '%;background:' + esc(color) + '"></div></div>' +
                (remaining > 0 && monthlyNeed > 0
                    ? '<div class="goal-suggestion">Save approx. <strong class="tabular">' + currency + ' ' + fmt(monthlyNeed) + '/month</strong> to finish on time</div>'
                    : (remaining <= 0 ? '<div class="goal-suggestion success">Target achieved</div>' : '')) +
                '<div class="goal-actions">' +
                    '<button type="button" class="btn-soft-emerald goal-deposit-btn" data-id="' + g.id + '">Add Money</button>' +
                    '<button type="button" class="btn-outline-sm goal-withdraw-btn" data-id="' + g.id + '">Withdraw</button>' +
                '</div>' +
            '</article>';
        }

        grid.innerHTML = html;

        grid.querySelectorAll('.goal-edit-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { showGoalForm(parseInt(btn.dataset.id, 10)); });
        });
        grid.querySelectorAll('.goal-deposit-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { showFundDialog(parseInt(btn.dataset.id, 10), 'deposit'); });
        });
        grid.querySelectorAll('.goal-withdraw-btn').forEach(function(btn) {
            btn.addEventListener('click', function() { showFundDialog(parseInt(btn.dataset.id, 10), 'withdraw'); });
        });
    }

    async function showGoalForm(goalId) {
        editingGoalId = goalId || null;
        var title = document.getElementById('goal-form-title');
        var delBtn = document.getElementById('btn-goal-delete');
        title.textContent = editingGoalId ? 'Edit Savings Goal' : 'New Savings Goal';
        delBtn.classList.toggle('hidden', !editingGoalId);

        if (editingGoalId) {
            var g = await Repository.savingsGoals.getById(editingGoalId);
            if (!g) return;
            document.getElementById('goal-name-input').value = g.name || '';
            document.getElementById('goal-target-input').value = g.targetAmount || '';
            document.getElementById('goal-saved-input').value = g.currentAmount || 0;
            document.getElementById('goal-date-input').value = g.targetDate || '';
            document.getElementById('goal-category-input').value = g.category || 'Emergency Fund';
            document.getElementById('goal-color-input').value = g.color || COLORS[0];
        } else {
            document.getElementById('goal-name-input').value = '';
            document.getElementById('goal-target-input').value = '';
            document.getElementById('goal-saved-input').value = '0';
            var nextYear = new Date();
            nextYear.setMonth(nextYear.getMonth() + 12);
            document.getElementById('goal-date-input').value = nextYear.toISOString().slice(0, 10);
            document.getElementById('goal-category-input').value = 'Emergency Fund';
            document.getElementById('goal-color-input').value = COLORS[0];
        }

        document.getElementById('dialog-goal-form').classList.remove('hidden');
        setTimeout(function() { document.getElementById('goal-name-input').focus(); }, 120);
    }

    function hideGoalForm() {
        document.getElementById('dialog-goal-form').classList.add('hidden');
        editingGoalId = null;
    }

    async function saveGoal() {
        var name = document.getElementById('goal-name-input').value.trim();
        var target = parseFloat(document.getElementById('goal-target-input').value);
        var saved = parseFloat(document.getElementById('goal-saved-input').value) || 0;
        var targetDate = document.getElementById('goal-date-input').value;
        var category = document.getElementById('goal-category-input').value;
        var color = document.getElementById('goal-color-input').value || COLORS[0];

        if (!name) { App.showToast('Enter a goal name'); return; }
        if (!target || target <= 0) { App.showToast('Enter a valid target amount'); return; }

        if (editingGoalId) {
            var existing = await Repository.savingsGoals.getById(editingGoalId);
            if (existing) {
                existing.name = name;
                existing.targetAmount = target;
                existing.currentAmount = saved;
                existing.targetDate = targetDate;
                existing.category = category;
                existing.color = color;
                await Repository.savingsGoals.update(existing);
                App.showToast('Goal updated');
            }
        } else {
            await Repository.savingsGoals.create({
                name: name,
                targetAmount: target,
                currentAmount: saved,
                targetDate: targetDate,
                category: category,
                color: color
            });
            App.showToast('Savings goal created');
        }

        hideGoalForm();
        await render();
        NotificationCenter.runChecks();
    }

    function deleteGoal() {
        if (!editingGoalId) return;
        var idToDelete = editingGoalId;
        App.showConfirm('Delete this savings goal?', async function() {
            await Repository.savingsGoals.remove(idToDelete);
            hideGoalForm();
            await render();
            App.showToast('Goal deleted');
        });
    }

    async function showFundDialog(goalId, mode) {
        var g = await Repository.savingsGoals.getById(goalId);
        if (!g) return;
        fundingGoalId = goalId;
        fundingMode = mode;

        document.getElementById('fund-dialog-title').textContent = mode === 'deposit' ? 'Add Money to Goal' : 'Withdraw from Goal';
        document.getElementById('fund-goal-name').textContent = g.name + ' (' + App.getCurrency() + ' ' + fmt(g.currentAmount) + ' / ' + fmt(g.targetAmount) + ')';
        document.getElementById('fund-amount-input').value = '';
        document.getElementById('fund-log-tx').checked = true;
        document.getElementById('fund-log-tx-label').textContent = mode === 'deposit'
            ? 'Also record as Cash Out in Cash Book'
            : 'Also record as Cash In in Cash Book';
        document.getElementById('btn-fund-save').textContent = mode === 'deposit' ? 'Add Funds' : 'Withdraw';

        document.getElementById('dialog-goal-fund').classList.remove('hidden');
        setTimeout(function() { document.getElementById('fund-amount-input').focus(); }, 120);
    }

    function hideFundDialog() {
        document.getElementById('dialog-goal-fund').classList.add('hidden');
        fundingGoalId = null;
    }

    async function submitFund() {
        if (!fundingGoalId) return;
        var amt = parseFloat(document.getElementById('fund-amount-input').value);
        if (!amt || amt <= 0) { App.showToast('Enter a valid amount'); return; }

        var g = await Repository.savingsGoals.getById(fundingGoalId);
        if (!g) return;

        var logTx = document.getElementById('fund-log-tx').checked;
        var now = new Date();
        var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
        var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

        if (fundingMode === 'deposit') {
            g.currentAmount = (parseFloat(g.currentAmount) || 0) + amt;
        } else {
            if (amt > g.currentAmount) {
                App.showToast('Cannot withdraw more than saved balance');
                return;
            }
            g.currentAmount = g.currentAmount - amt;
        }

        await Repository.savingsGoals.update(g);

        if (logTx && App.getCurrentAccountId()) {
            await Repository.transactions.create({
                accountId: App.getCurrentAccountId(),
                type: fundingMode === 'deposit' ? 'cashOut' : 'cashIn',
                amount: amt,
                description: (fundingMode === 'deposit' ? 'Saved for ' : 'Withdrawn from ') + g.name,
                category: fundingMode === 'deposit' ? 'Savings Deposit' : 'Savings Withdrawal',
                date: dateStr,
                time: timeStr
            });
            TransactionList.render();
        }

        hideFundDialog();
        await render();
        NotificationCenter.runChecks();
        App.showToast(fundingMode === 'deposit' ? 'Funds added to ' + g.name : 'Withdrawn from ' + g.name);
    }

    function init() {
        var btnNew = document.getElementById('btn-add-goal');
        if (btnNew) btnNew.addEventListener('click', function() { showGoalForm(); });

        var btnSave = document.getElementById('btn-goal-save');
        if (btnSave) btnSave.addEventListener('click', saveGoal);

        var btnCancel = document.getElementById('btn-goal-cancel');
        if (btnCancel) btnCancel.addEventListener('click', hideGoalForm);

        var btnDel = document.getElementById('btn-goal-delete');
        if (btnDel) btnDel.addEventListener('click', deleteGoal);

        var overlay = document.getElementById('dialog-goal-form');
        if (overlay) overlay.addEventListener('click', function(e) { if (e.target === overlay) hideGoalForm(); });

        var btnFundSave = document.getElementById('btn-fund-save');
        if (btnFundSave) btnFundSave.addEventListener('click', submitFund);

        var btnFundCancel = document.getElementById('btn-fund-cancel');
        if (btnFundCancel) btnFundCancel.addEventListener('click', hideFundDialog);

        var fundOverlay = document.getElementById('dialog-goal-fund');
        if (fundOverlay) fundOverlay.addEventListener('click', function(e) { if (e.target === fundOverlay) hideFundDialog(); });
    }

    return {
        init: init,
        render: render,
        showGoalForm: showGoalForm
    };
})();
