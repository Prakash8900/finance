/**
 * Fibbl – Transactions Module
 * Handles the main transaction list view: rendering, filtering, sorting, date navigation.
 */
const TransactionList = (() => {

    // ── State ────────────────────────────────────────────────
    let currentFilter = 'all';     // all | daily | weekly | monthly | yearly | date | dateRange
    let currentDate = new Date();  // Reference date for navigation
    let sortOrder = 'desc';        // desc | asc
    let searchKeyword = '';
    let dateRangeStart = '';
    let dateRangeEnd = '';

    // ── Helpers ──────────────────────────────────────────────

    function formatAmount(n) {
        if (n === undefined || n === null) return '0';
        return Number(n).toLocaleString('en-IN');
    }

    function formatDate(dateStr, timeStr) {
        if (!dateStr) return '';
        var d = new Date(dateStr + 'T' + (timeStr || '12:00'));
        var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        var day = days[d.getDay()];
        var dd = String(d.getDate()).padStart(2, '0');
        var mon = months[d.getMonth()];
        var yyyy = d.getFullYear();

        var hh = d.getHours();
        var mm = String(d.getMinutes()).padStart(2, '0');
        var ampm = hh >= 12 ? 'PM' : 'AM';
        hh = hh % 12 || 12;
        hh = String(hh).padStart(2, '0');

        return day + ', ' + dd + ' ' + mon + ' ' + yyyy + ' ' + hh + ':' + mm + ' ' + ampm;
    }

    function toISODate(d) {
        return d.getFullYear() + '-' +
            String(d.getMonth() + 1).padStart(2, '0') + '-' +
            String(d.getDate()).padStart(2, '0');
    }

    function startOfWeek(d) {
        var day = d.getDay();
        var diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
        return new Date(d.getFullYear(), d.getMonth(), diff);
    }

    function endOfWeek(d) {
        var s = startOfWeek(d);
        return new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    }

    // ── Date Label ───────────────────────────────────────────

    function getDateLabel() {
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var d = currentDate;

        switch (currentFilter) {
            case 'all':
                return 'All';
            case 'daily':
                var today = new Date();
                if (toISODate(d) === toISODate(today)) return 'Today';
                return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
            case 'weekly':
                var ws = startOfWeek(d);
                var we = endOfWeek(d);
                return ws.getDate() + ' ' + months[ws.getMonth()] + ' - ' +
                       we.getDate() + ' ' + months[we.getMonth()] + ' ' + we.getFullYear();
            case 'monthly':
                return months[d.getMonth()] + ' ' + d.getFullYear();
            case 'yearly':
                return String(d.getFullYear());
            case 'date':
                return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
            case 'dateRange':
                if (dateRangeStart && dateRangeEnd) {
                    var s = new Date(dateRangeStart);
                    var e = new Date(dateRangeEnd);
                    return s.getDate() + ' ' + months[s.getMonth()] + ' - ' +
                           e.getDate() + ' ' + months[e.getMonth()] + ' ' + e.getFullYear();
                }
                return 'Custom Range';
            default:
                return 'All';
        }
    }

    // ── Filter Transactions ──────────────────────────────────

    function filterTransactions(transactions) {
        var d = currentDate;
        var filtered;

        switch (currentFilter) {
            case 'daily':
                var target = toISODate(d);
                filtered = transactions.filter(function(t) { return t.date === target; });
                break;

            case 'weekly':
                var ws = toISODate(startOfWeek(d));
                var we = toISODate(endOfWeek(d));
                filtered = transactions.filter(function(t) {
                    return t.date >= ws && t.date <= we;
                });
                break;

            case 'monthly':
                var monthPrefix = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
                filtered = transactions.filter(function(t) {
                    return t.date && t.date.startsWith(monthPrefix);
                });
                break;

            case 'yearly':
                var yearPrefix = String(d.getFullYear());
                filtered = transactions.filter(function(t) {
                    return t.date && t.date.startsWith(yearPrefix);
                });
                break;

            case 'date':
                var specificDate = toISODate(d);
                filtered = transactions.filter(function(t) { return t.date === specificDate; });
                break;

            case 'dateRange':
                filtered = transactions.filter(function(t) {
                    return t.date >= dateRangeStart && t.date <= dateRangeEnd;
                });
                break;

            default: // 'all'
                filtered = transactions.slice();
        }

        // Apply keyword search
        if (searchKeyword) {
            var kw = searchKeyword.toLowerCase();
            filtered = filtered.filter(function(t) {
                return (t.description && t.description.toLowerCase().indexOf(kw) !== -1) ||
                       (t.category && t.category.toLowerCase().indexOf(kw) !== -1);
            });
        }

        return filtered;
    }

    // ── Sort ─────────────────────────────────────────────────

    function sortTransactions(transactions) {
        return transactions.sort(function(a, b) {
            var dateA = a.date + (a.time || '00:00');
            var dateB = b.date + (b.time || '00:00');
            return sortOrder === 'desc' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB);
        });
    }

    // ── Render ───────────────────────────────────────────────

    async function render() {
        var accountId = App.getCurrentAccountId();
        if (!accountId) return;

        var allTxns = await Repository.transactions.getByAccount(accountId);
        var filtered = filterTransactions(allTxns);
        var sorted = sortTransactions(filtered);

        var list = document.getElementById('transaction-list');
        var currency = App.getCurrency();
        var masked = App.isBalanceHidden ? App.isBalanceHidden() : false;
        var maskAmt = function(txt) { return masked ? '•••••' : txt; };

        if (sorted.length === 0) {
            list.innerHTML = '<div class="empty-state-card compact">' +
                '<div class="empty-icon-circle accent">' +
                '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>' +
                '</div>' +
                '<div class="empty-title">No transactions found</div>' +
                '<div class="empty-sub">Tap Cash In or Cash Out to add your first entry, or import a bank statement.</div>' +
                '</div>';
        } else {
            // Group transactions by date key
            var groups = [];
            var groupMap = {};
            var todayIso = toISODate(new Date());
            var yest = new Date(); yest.setDate(yest.getDate() - 1);
            var yestIso = toISODate(yest);
            var monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

            var formatGroupLabel = function(iso) {
                if (!iso) return 'Unknown Date';
                if (iso === todayIso) return 'Today';
                if (iso === yestIso) return 'Yesterday';
                var dObj = new Date(iso + 'T12:00');
                return dObj.getDate() + ' ' + monthsShort[dObj.getMonth()] + ' ' + dObj.getFullYear();
            };

            for (var i = 0; i < sorted.length; i++) {
                var tx = sorted[i];
                var gKey = tx.date || 'unknown';
                if (!groupMap[gKey]) {
                    groupMap[gKey] = { key: gKey, label: formatGroupLabel(tx.date), net: 0, items: [] };
                    groups.push(groupMap[gKey]);
                }
                groupMap[gKey].items.push(tx);
                groupMap[gKey].net += tx.type === 'cashIn' ? (parseFloat(tx.amount) || 0) : -(parseFloat(tx.amount) || 0);
            }

            var html = '';
            for (var g = 0; g < groups.length; g++) {
                var grp = groups[g];
                var netCls = grp.net > 0 ? 'emerald' : (grp.net < 0 ? 'crimson' : '');
                var netPrefix = grp.net > 0 ? '+' : (grp.net < 0 ? '-' : '');
                var netTxt = netPrefix + currency + ' ' + formatAmount(Math.abs(grp.net));

                html += '<div class="tx-date-group">' +
                    '<div class="tx-date-head">' +
                        '<span class="tx-date-title">' + escapeHtml(grp.label) + '</span>' +
                        '<span class="tx-date-net tabular ' + netCls + '">' + maskAmt(netTxt) + '</span>' +
                    '</div>';

                for (var j = 0; j < grp.items.length; j++) {
                    var t = grp.items[j];
                    var isIn = t.type === 'cashIn';
                    var displayName = t.description || t.category || 'Transaction';
                    var timeLabel = t.time ? t.time : '';
                    var catText = t.category ? escapeHtml(t.category) : '';
                    var metaLine = [catText, timeLabel, t.attachment ? 'Receipt' : ''].filter(Boolean).join(' · ') || (isIn ? 'Income' : 'Expense');
                    var arrowSvg = isIn
                        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>'
                        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/></svg>';
                    var amtText = (isIn ? '+' : '-') + currency + ' ' + formatAmount(t.amount);

                    html += '<div class="tx-row ' + (isIn ? 'is-in' : 'is-out') + '" data-id="' + t.id + '" role="listitem" tabindex="0">' +
                        '<div class="tx-avatar ' + (isIn ? 'in' : 'out') + '">' + arrowSvg + '</div>' +
                        '<div class="tx-info">' +
                            '<div class="tx-description">' + escapeHtml(displayName) + '</div>' +
                            '<div class="tx-datetime">' + metaLine + '</div>' +
                        '</div>' +
                        '<div class="tx-amount-col">' +
                            '<div class="tx-amount-val tabular ' + (isIn ? 'cash-in-color' : 'cash-out-color') + '">' +
                                maskAmt(amtText) +
                            '</div>' +
                        '</div>' +
                    '</div>';
                }

                html += '</div>';
            }
            list.innerHTML = html;
        }

        var dateLabelEl = document.getElementById('date-label');
        if (dateLabelEl) dateLabelEl.textContent = getDateLabel();

        var countEl = document.getElementById('tx-count-label');
        if (countEl) countEl.textContent = sorted.length + (sorted.length === 1 ? ' entry' : ' entries');

        updateSummary(filtered, accountId);
        if (App.refreshQuickWidgets) App.refreshQuickWidgets();
    }

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // ── Summary ──────────────────────────────────────────────

    async function updateSummary(transactions, accountId) {
        var totalIn = 0;
        var totalOut = 0;
        var currency = App.getCurrency();
        var masked = App.isBalanceHidden ? App.isBalanceHidden() : false;
        var m = function(txt) { return masked ? '•••••' : txt; };

        for (var i = 0; i < transactions.length; i++) {
            if (transactions[i].type === 'cashIn') {
                totalIn += transactions[i].amount;
            } else {
                totalOut += transactions[i].amount;
            }
        }

        var balance = totalIn - totalOut;
        var rate = totalIn > 0 ? Math.max(0, Math.round((balance / totalIn) * 100)) : 0;

        document.getElementById('summary-total-in').textContent = m(currency + ' ' + formatAmount(totalIn));
        document.getElementById('summary-total-out').textContent = m(currency + ' ' + formatAmount(totalOut));
        document.getElementById('summary-balance').textContent = m((balance < 0 ? '-' : '') + currency + ' ' + formatAmount(Math.abs(balance)));

        var rateEl = document.getElementById('hero-savings-rate');
        if (rateEl) rateEl.textContent = masked ? 'Hidden' : (rate + '% saved');

        var account = await Repository.accounts.getById(accountId);
        var openingBalance = account ? (account.openingBalance || 0) : 0;
        var totalBalance = openingBalance + balance;

        document.getElementById('summary-opening-balance').textContent = m(currency + ' ' + formatAmount(openingBalance));
        document.getElementById('summary-total-balance').textContent = m((totalBalance < 0 ? '-' : '') + currency + ' ' + formatAmount(Math.abs(totalBalance)));
    }

    // ── Navigation ───────────────────────────────────────────

    function navigatePrev() {
        switch (currentFilter) {
            case 'daily':
            case 'date':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 1);
                break;
            case 'weekly':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 7);
                break;
            case 'monthly':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
                break;
            case 'yearly':
                currentDate = new Date(currentDate.getFullYear() - 1, 0, 1);
                break;
        }
        render();
    }

    function navigateNext() {
        switch (currentFilter) {
            case 'daily':
            case 'date':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 1);
                break;
            case 'weekly':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 7);
                break;
            case 'monthly':
                currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
                break;
            case 'yearly':
                currentDate = new Date(currentDate.getFullYear() + 1, 0, 1);
                break;
        }
        render();
    }

    // ── Public API ───────────────────────────────────────────

    function setFilter(filter) {
        currentFilter = filter;
        currentDate = new Date();
        searchKeyword = '';
        dateRangeStart = '';
        dateRangeEnd = '';

        // Update pill active state
        var pills = document.querySelectorAll('.pill');
        pills.forEach(function(p) {
            p.classList.toggle('active', p.dataset.filter === filter);
        });

        render();
    }

    function setDateFilter(date) {
        currentFilter = 'date';
        currentDate = new Date(date);

        var pills = document.querySelectorAll('.pill');
        pills.forEach(function(p) { p.classList.remove('active'); });

        render();
    }

    function setDateRange(start, end) {
        currentFilter = 'dateRange';
        dateRangeStart = start;
        dateRangeEnd = end;

        var pills = document.querySelectorAll('.pill');
        pills.forEach(function(p) { p.classList.remove('active'); });

        render();
    }

    function setSearch(keyword) {
        searchKeyword = keyword;
        render();
    }

    function clearSearch() {
        searchKeyword = '';
        render();
    }

    function setSortOrder(order) {
        sortOrder = order;
        Repository.settings.set('sortOrder', order);
        render();
    }

    function getSortOrder() {
        return sortOrder;
    }

    function getCurrentFilter() {
        return currentFilter;
    }

    async function initSortOrder() {
        var saved = await Repository.settings.get('sortOrder');
        if (saved) sortOrder = saved;
    }

    // For reports
    async function getFilteredTransactions() {
        var accountId = App.getCurrentAccountId();
        if (!accountId) return [];
        var allTxns = await Repository.transactions.getByAccount(accountId);
        var filtered = filterTransactions(allTxns);
        return sortTransactions(filtered);
    }

    async function getTransactionsByRange(start, end) {
        var accountId = App.getCurrentAccountId();
        if (!accountId) return [];
        var txns = await Repository.transactions.getByDateRange(accountId, start, end);
        return sortTransactions(txns);
    }

    return {
        render: render,
        setFilter: setFilter,
        setDateFilter: setDateFilter,
        setDateRange: setDateRange,
        setSearch: setSearch,
        clearSearch: clearSearch,
        setSortOrder: setSortOrder,
        getSortOrder: getSortOrder,
        getCurrentFilter: getCurrentFilter,
        navigatePrev: navigatePrev,
        navigateNext: navigateNext,
        initSortOrder: initSortOrder,
        getFilteredTransactions: getFilteredTransactions,
        getTransactionsByRange: getTransactionsByRange,
        formatAmount: formatAmount,
        formatDate: formatDate
    };
})();
