/**
 * Fibbl – Analytics, Charts & Monthly Budgets Module
 * Pure crisp SVG cash-flow trend chart, category donut breakdown,
 * savings rate metrics, and category spending limits.
 */
const AnalyticsManager = (() => {
    let period = 'month'; // month | quarter | year | all
    const PALETTE = ['#059669', '#0284C7', '#7C3AED', '#D97706', '#DC2626', '#0D9488', '#64748B', '#E11D48'];

    function esc(str) {
        var d = document.createElement('div');
        d.textContent = str === null || str === undefined ? '' : String(str);
        return d.innerHTML;
    }

    function fmt(n) {
        return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }

    function filterByPeriod(txns) {
        var now = new Date();
        if (period === 'all') return txns;
        if (period === 'month') {
            var pfx = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
            return txns.filter(function(t) { return t.date && t.date.indexOf(pfx) === 0; });
        }
        if (period === 'year') {
            var ypfx = String(now.getFullYear());
            return txns.filter(function(t) { return t.date && t.date.indexOf(ypfx) === 0; });
        }
        // Last 3 months
        var start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
        var startStr = start.getFullYear() + '-' + String(start.getMonth() + 1).padStart(2, '0') + '-01';
        return txns.filter(function(t) { return t.date && t.date >= startStr; });
    }

    function renderBarChart(allTxns, currency) {
        var container = document.getElementById('analytics-bar-chart');
        if (!container) return;

        var now = new Date();
        var months = [];
        var labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        for (var i = 5; i >= 0; i--) {
            var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            months.push({ key: key, label: labels[d.getMonth()], income: 0, expense: 0 });
        }

        for (var t = 0; t < allTxns.length; t++) {
            var tx = allTxns[t];
            if (!tx.date) continue;
            var mk = tx.date.slice(0, 7);
            for (var m = 0; m < months.length; m++) {
                if (months[m].key === mk) {
                    if (tx.type === 'cashIn') months[m].income += tx.amount;
                    else months[m].expense += tx.amount;
                }
            }
        }

        var maxVal = 100;
        for (var k = 0; k < months.length; k++) {
            maxVal = Math.max(maxVal, months[k].income, months[k].expense);
        }

        var w = 520, h = 210, padL = 12, padR = 12, padT = 18, padB = 34;
        var plotH = h - padT - padB;
        var groupW = (w - padL - padR) / 6;
        var barW = 20;

        var svg = '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet">';
        // Horizontal grid lines
        for (var g = 0; g <= 3; g++) {
            var gy = padT + (plotH / 3) * g;
            svg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" class="chart-grid-line"/>';
        }

        for (var idx = 0; idx < months.length; idx++) {
            var item = months[idx];
            var cx = padL + groupW * idx + groupW / 2;
            var incH = Math.max(item.income > 0 ? 4 : 0, (item.income / maxVal) * plotH);
            var expH = Math.max(item.expense > 0 ? 4 : 0, (item.expense / maxVal) * plotH);

            svg += '<g class="chart-bar-group">' +
                '<rect x="' + (cx - barW - 2).toFixed(1) + '" y="' + (padT + plotH - incH).toFixed(1) + '" width="' + barW + '" height="' + incH.toFixed(1) + '" rx="5" fill="#059669">' +
                    '<title>' + item.label + ' Income: ' + currency + ' ' + fmt(item.income) + '</title>' +
                '</rect>' +
                '<rect x="' + (cx + 2).toFixed(1) + '" y="' + (padT + plotH - expH).toFixed(1) + '" width="' + barW + '" height="' + expH.toFixed(1) + '" rx="5" fill="#DC2626" opacity="0.88">' +
                    '<title>' + item.label + ' Expense: ' + currency + ' ' + fmt(item.expense) + '</title>' +
                '</rect>' +
                '<text x="' + cx.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" class="chart-axis-label">' + item.label + '</text>' +
            '</g>';
        }
        svg += '</svg>';
        container.innerHTML = svg;
    }

    function renderCategoryBreakdown(filteredTxns, currency) {
        var donutEl = document.getElementById('analytics-donut');
        var listEl = document.getElementById('analytics-cat-list');
        if (!donutEl || !listEl) return;

        var map = {};
        var total = 0;
        for (var i = 0; i < filteredTxns.length; i++) {
            var t = filteredTxns[i];
            if (t.type === 'cashOut') {
                var cat = t.category || 'Uncategorized';
                map[cat] = (map[cat] || 0) + (parseFloat(t.amount) || 0);
                total += parseFloat(t.amount) || 0;
            }
        }

        var entries = Object.keys(map).map(function(k) { return { name: k, amount: map[k] }; });
        entries.sort(function(a, b) { return b.amount - a.amount; });

        if (entries.length === 0 || total <= 0) {
            donutEl.innerHTML = '<svg viewBox="0 0 140 140" width="140" height="140"><circle cx="70" cy="70" r="52" fill="none" class="goal-ring-track" stroke-width="18"/><text x="70" y="74" text-anchor="middle" class="chart-center-label">No data</text></svg>';
            listEl.innerHTML = '<div class="muted-note">Record expenses to see your category spending breakdown.</div>';
            return;
        }

        var circ = 2 * Math.PI * 52;
        var offset = 0;
        var svg = '<svg viewBox="0 0 140 140" width="148" height="148" class="donut-svg">';
        svg += '<circle cx="70" cy="70" r="52" fill="none" class="goal-ring-track" stroke-width="18"/>';
        var topEntries = entries.slice(0, 6);
        var restAmt = entries.slice(6).reduce(function(acc, it) { return acc + it.amount; }, 0);
        if (restAmt > 0) topEntries.push({ name: 'Other', amount: restAmt });

        for (var j = 0; j < topEntries.length; j++) {
            var seg = (topEntries[j].amount / total) * circ;
            svg += '<circle cx="70" cy="70" r="52" fill="none" stroke="' + PALETTE[j % PALETTE.length] + '" stroke-width="18" ' +
                'stroke-dasharray="' + Math.max(1, seg - 2).toFixed(1) + ' ' + circ.toFixed(1) + '" ' +
                'stroke-dashoffset="' + (-offset).toFixed(1) + '" transform="rotate(-90 70 70)">' +
                '<title>' + esc(topEntries[j].name) + ': ' + currency + ' ' + fmt(topEntries[j].amount) + '</title></circle>';
            offset += seg;
        }
        svg += '<text x="70" y="66" text-anchor="middle" class="chart-center-sub">Spent</text>';
        svg += '<text x="70" y="84" text-anchor="middle" class="chart-center-val">' + currency + fmt(total) + '</text>';
        svg += '</svg>';
        donutEl.innerHTML = svg;

        var html = '';
        for (var n = 0; n < topEntries.length; n++) {
            var pct = Math.round((topEntries[n].amount / total) * 100);
            html += '<div class="cat-rank-row">' +
                '<span class="cat-swatch" style="background:' + PALETTE[n % PALETTE.length] + '"></span>' +
                '<div class="cat-rank-info">' +
                    '<div class="cat-rank-top"><span>' + esc(topEntries[n].name) + '</span><span class="tabular">' + currency + ' ' + fmt(topEntries[n].amount) + ' · ' + pct + '%</span></div>' +
                    '<div class="cat-mini-bar"><div class="cat-mini-fill" style="width:' + pct + '%;background:' + PALETTE[n % PALETTE.length] + '"></div></div>' +
                '</div>' +
            '</div>';
        }
        listEl.innerHTML = html;
    }

    async function renderBudgets(allTxns, currency) {
        var listEl = document.getElementById('budget-list');
        if (!listEl) return;

        var budgets = await Repository.budgets.getAll();
        var now = new Date();
        var monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
        var spentMap = {};
        for (var i = 0; i < allTxns.length; i++) {
            var tx = allTxns[i];
            if (tx.type === 'cashOut' && tx.date && tx.date.indexOf(monthKey) === 0 && tx.category) {
                spentMap[tx.category] = (spentMap[tx.category] || 0) + (parseFloat(tx.amount) || 0);
            }
        }

        if (budgets.length === 0) {
            listEl.innerHTML = '<div class="muted-note">Set monthly limits for Food, Rent, Shopping, or Transport to get automatic overspending alerts.</div>';
            return;
        }

        var html = '';
        for (var b = 0; b < budgets.length; b++) {
            var bud = budgets[b];
            var spent = spentMap[bud.category] || 0;
            var pct = bud.monthlyLimit > 0 ? Math.min(100, Math.round((spent / bud.monthlyLimit) * 100)) : 0;
            var rawPct = bud.monthlyLimit > 0 ? Math.round((spent / bud.monthlyLimit) * 100) : 0;
            var barColor = rawPct >= 100 ? '#DC2626' : (rawPct >= 80 ? '#D97706' : '#059669');
            var statusLbl = rawPct >= 100 ? 'Exceeded' : (rawPct >= 80 ? 'Near limit' : 'On track');

            html += '<div class="budget-row">' +
                '<div class="budget-row-top">' +
                    '<div><div class="budget-cat">' + esc(bud.category) + '</div><div class="budget-status" style="color:' + barColor + '">' + statusLbl + ' · ' + rawPct + '%</div></div>' +
                    '<div class="budget-right">' +
                        '<span class="tabular"><strong>' + currency + ' ' + fmt(spent) + '</strong> / ' + currency + ' ' + fmt(bud.monthlyLimit) + '</span>' +
                        '<button type="button" class="icon-btn-sm budget-del-btn" data-id="' + bud.id + '" aria-label="Remove budget">×</button>' +
                    '</div>' +
                '</div>' +
                '<div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + pct + '%;background:' + barColor + '"></div></div>' +
            '</div>';
        }
        listEl.innerHTML = html;

        listEl.querySelectorAll('.budget-del-btn').forEach(function(btn) {
            btn.addEventListener('click', async function() {
                await Repository.budgets.remove(parseInt(btn.dataset.id, 10));
                render();
                App.showToast('Budget removed');
            });
        });
    }

    async function render() {
        var accountId = App.getCurrentAccountId();
        var allTxns = accountId ? await Repository.transactions.getByAccount(accountId) : await Repository.transactions.getAll();
        var filtered = filterByPeriod(allTxns);
        var currency = App.getCurrency();

        var totalIn = 0, totalOut = 0;
        var catTotals = {};
        for (var i = 0; i < filtered.length; i++) {
            if (filtered[i].type === 'cashIn') {
                totalIn += filtered[i].amount;
            } else {
                totalOut += filtered[i].amount;
                var ck = filtered[i].category || 'Other';
                catTotals[ck] = (catTotals[ck] || 0) + filtered[i].amount;
            }
        }
        var net = totalIn - totalOut;
        var savingsRate = totalIn > 0 ? Math.round((net / totalIn) * 100) : 0;
        var masked = App.isBalanceHidden ? App.isBalanceHidden() : false;
        var m = function(txt) { return masked ? '•••••' : txt; };

        document.getElementById('an-kpi-in').textContent = m(currency + ' ' + fmt(totalIn));
        document.getElementById('an-kpi-out').textContent = m(currency + ' ' + fmt(totalOut));
        document.getElementById('an-kpi-net').textContent = m((net < 0 ? '-' : '') + currency + ' ' + fmt(Math.abs(net)));
        document.getElementById('an-kpi-rate').textContent = masked ? '••%' : (savingsRate + '%');

        // Smart Insights card
        var insightsEl = document.getElementById('analytics-insights');
        if (insightsEl) {
            var now = new Date();
            var dayOfMonth = Math.max(1, now.getDate());
            var daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
            var mKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
            var thisMonthOut = 0;
            for (var k = 0; k < allTxns.length; k++) {
                if (allTxns[k].type === 'cashOut' && allTxns[k].date && allTxns[k].date.indexOf(mKey) === 0) {
                    thisMonthOut += parseFloat(allTxns[k].amount) || 0;
                }
            }
            var avgDaily = Math.round(thisMonthOut / dayOfMonth);
            var projected = Math.round(avgDaily * daysInMonth);
            var topCat = 'None', topAmt = 0;
            Object.keys(catTotals).forEach(function(cat) {
                if (catTotals[cat] > topAmt) { topAmt = catTotals[cat]; topCat = cat; }
            });

            var verdict = totalIn === 0 && totalOut === 0
                ? 'Start recording transactions to unlock personalized cash-flow insights.'
                : (savingsRate >= 25
                    ? 'Strong month — you are keeping ' + savingsRate + '% of your income.'
                    : (savingsRate >= 0
                        ? 'Balanced cash flow. Reducing ' + esc(topCat) + ' could boost savings.'
                        : 'Expenses exceed income this period. Review top categories below.'));

            insightsEl.innerHTML =
                '<div class="insight-verdict">' + verdict + '</div>' +
                '<div class="insight-mini-grid">' +
                    '<div class="insight-mini"><span class="stat-micro-label">Avg Daily Spend</span><strong class="tabular">' + m(currency + ' ' + fmt(avgDaily)) + '</strong></div>' +
                    '<div class="insight-mini"><span class="stat-micro-label">Est. Month-End</span><strong class="tabular">' + m(currency + ' ' + fmt(projected)) + '</strong></div>' +
                    '<div class="insight-mini"><span class="stat-micro-label">Top Category</span><strong>' + esc(topCat) + '</strong></div>' +
                '</div>';
        }

        renderBarChart(allTxns, currency);
        renderCategoryBreakdown(filtered, currency);
        await renderBudgets(allTxns, currency);
    }

    async function showBudgetDialog() {
        var sel = document.getElementById('budget-category-select');
        var cats = await Repository.categories.getByType('cashOut');
        sel.innerHTML = '';
        for (var i = 0; i < cats.length; i++) {
            var opt = document.createElement('option');
            opt.value = cats[i].name;
            opt.textContent = cats[i].name;
            sel.appendChild(opt);
        }
        document.getElementById('budget-limit-input').value = '';
        document.getElementById('dialog-budget-form').classList.remove('hidden');
        setTimeout(function() { document.getElementById('budget-limit-input').focus(); }, 120);
    }

    function hideBudgetDialog() {
        document.getElementById('dialog-budget-form').classList.add('hidden');
    }

    async function saveBudget() {
        var cat = document.getElementById('budget-category-select').value;
        var limit = parseFloat(document.getElementById('budget-limit-input').value);
        if (!cat || !limit || limit <= 0) {
            App.showToast('Enter a valid monthly limit');
            return;
        }
        await Repository.budgets.set(cat, limit);
        hideBudgetDialog();
        await render();
        NotificationCenter.runChecks();
        App.showToast('Budget saved for ' + cat);
    }

    function init() {
        document.querySelectorAll('.an-period-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                period = btn.dataset.period;
                document.querySelectorAll('.an-period-btn').forEach(function(b) {
                    b.classList.toggle('active', b === btn);
                });
                render();
            });
        });

        var btnAdd = document.getElementById('btn-add-budget');
        if (btnAdd) btnAdd.addEventListener('click', showBudgetDialog);

        var btnSave = document.getElementById('btn-budget-save');
        if (btnSave) btnSave.addEventListener('click', saveBudget);

        var btnCancel = document.getElementById('btn-budget-cancel');
        if (btnCancel) btnCancel.addEventListener('click', hideBudgetDialog);

        var overlay = document.getElementById('dialog-budget-form');
        if (overlay) overlay.addEventListener('click', function(e) { if (e.target === overlay) hideBudgetDialog(); });
    }

    return {
        init: init,
        render: render,
        showBudgetDialog: showBudgetDialog
    };
})();
