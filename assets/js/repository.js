/**
 * Fibbl - Repository Module
 * Data access layer for all IndexedDB operations.
 * UI code should use these methods instead of touching IndexedDB directly.
 */
const Repository = (() => {

    // ── Helpers ──────────────────────────────────────────────

    function getStore(storeName, mode) {
        mode = mode || 'readonly';
        const tx = DB.getDB().transaction(storeName, mode);
        return tx.objectStore(storeName);
    }

    function promisify(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // ── Accounts ─────────────────────────────────────────────

    const accounts = {
        getAll: function() {
            return promisify(getStore('accounts').getAll());
        },

        getActive: async function() {
            const all = await this.getAll();
            return all.filter(function(a) { return !a.isArchived; });
        },

        getById: function(id) {
            return promisify(getStore('accounts').get(id));
        },

        getDefault: async function() {
            const all = await this.getAll();
            return all.find(function(a) { return a.isDefault && !a.isArchived; })
                || all.find(function(a) { return !a.isArchived; })
                || null;
        },

        create: function(data) {
            var account = {
                name: data.name,
                openingBalance: parseFloat(data.openingBalance) || 0,
                isDefault: data.isDefault || false,
                isArchived: false,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            return promisify(getStore('accounts', 'readwrite').add(account));
        },

        update: function(account) {
            account.updatedAt = new Date().toISOString();
            return promisify(getStore('accounts', 'readwrite').put(account));
        },

        remove: async function(id) {
            // Delete all transactions for this account first
            var txns = await transactions.getByAccount(id);
            for (var i = 0; i < txns.length; i++) {
                await transactions.remove(txns[i].id);
            }
            return promisify(getStore('accounts', 'readwrite').delete(id));
        },

        setDefault: async function(id) {
            var all = await this.getAll();
            for (var i = 0; i < all.length; i++) {
                all[i].isDefault = (all[i].id === id);
                await this.update(all[i]);
            }
        }
    };

    // ── Transactions ─────────────────────────────────────────

    const transactions = {
        getAll: function() {
            return promisify(getStore('transactions').getAll());
        },

        getByAccount: function(accountId) {
            var index = getStore('transactions').index('accountId');
            return promisify(index.getAll(accountId));
        },

        getById: function(id) {
            return promisify(getStore('transactions').get(id));
        },

        create: function(data) {
            var transaction = {
                accountId: data.accountId,
                type: data.type,
                amount: parseFloat(data.amount),
                description: data.description || '',
                category: data.category || '',
                date: data.date,
                time: data.time || '',
                attachment: data.attachment || null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            return promisify(getStore('transactions', 'readwrite').add(transaction));
        },

        update: function(transaction) {
            transaction.updatedAt = new Date().toISOString();
            return promisify(getStore('transactions', 'readwrite').put(transaction));
        },

        remove: function(id) {
            return promisify(getStore('transactions', 'readwrite').delete(id));
        },

        /**
         * Bulk insert transactions in a single IndexedDB transaction.
         * Returns { inserted, errors } counts.
         * On critical error, the entire batch is rolled back.
         */
        bulkCreate: function(items) {
            return new Promise(function(resolve, reject) {
                if (!items || items.length === 0) {
                    resolve({ inserted: 0, errors: 0 });
                    return;
                }

                var db = DB.getDB();
                var tx = db.transaction('transactions', 'readwrite');
                var store = tx.objectStore('transactions');
                var inserted = 0;
                var errors = 0;

                tx.oncomplete = function() {
                    resolve({ inserted: inserted, errors: errors });
                };

                tx.onerror = function() {
                    reject(tx.error);
                };

                tx.onabort = function() {
                    reject(new Error('Bulk import transaction aborted'));
                };

                var now = new Date().toISOString();

                for (var i = 0; i < items.length; i++) {
                    (function(item) {
                        var record = {
                            accountId: item.accountId,
                            type: item.type,
                            amount: parseFloat(item.amount),
                            description: item.description || '',
                            category: item.category || '',
                            date: item.date,
                            time: item.time || '12:00',
                            attachment: item.attachment || null,
                            createdAt: now,
                            updatedAt: now
                        };
                        var req = store.add(record);
                        req.onsuccess = function() { inserted++; };
                        req.onerror = function() { errors++; req.preventDefault(); };
                    })(items[i]);
                }
            });
        },

        search: async function(accountId, keyword) {
            var all = await this.getByAccount(accountId);
            var lower = keyword.toLowerCase();
            return all.filter(function(t) {
                return (t.description && t.description.toLowerCase().indexOf(lower) !== -1)
                    || (t.category && t.category.toLowerCase().indexOf(lower) !== -1);
            });
        },

        getByDateRange: async function(accountId, startDate, endDate) {
            var all = await this.getByAccount(accountId);
            return all.filter(function(t) {
                return t.date >= startDate && t.date <= endDate;
            });
        }
    };

    // ── Categories ───────────────────────────────────────────

    const categories = {
        getAll: function() {
            return promisify(getStore('categories').getAll());
        },

        getByType: function(type) {
            var index = getStore('categories').index('type');
            return promisify(index.getAll(type));
        },

        create: async function(data) {
            var category = {
                name: data.name,
                type: data.type,
                createdAt: new Date().toISOString()
            };
            try {
                return await promisify(getStore('categories', 'readwrite').add(category));
            } catch (e) {
                // Ignore duplicate name errors
                return null;
            }
        },

        remove: function(id) {
            return promisify(getStore('categories', 'readwrite').delete(id));
        }
    };

    // ── Settings ─────────────────────────────────────────────

    const settings = {
        get: async function(key) {
            try {
                var result = await promisify(getStore('settings').get(key));
                return result ? result.value : null;
            } catch (e) {
                return null;
            }
        },

        set: function(key, value) {
            return promisify(getStore('settings', 'readwrite').put({ key: key, value: value }));
        },

        getAll: function() {
            return promisify(getStore('settings').getAll());
        },

        clear: function() {
            return promisify(getStore('settings', 'readwrite').clear());
        }
    };

    // ── Savings Goals ────────────────────────────────────────

    const savingsGoals = {
        getAll: function() {
            return promisify(getStore('savingsGoals').getAll());
        },

        getById: function(id) {
            return promisify(getStore('savingsGoals').get(id));
        },

        create: function(data) {
            var now = new Date().toISOString();
            var goal = {
                name: data.name,
                targetAmount: parseFloat(data.targetAmount) || 0,
                currentAmount: parseFloat(data.currentAmount) || 0,
                targetDate: data.targetDate || '',
                category: data.category || 'General',
                color: data.color || '#059669',
                notes: data.notes || '',
                createdAt: now,
                updatedAt: now
            };
            return promisify(getStore('savingsGoals', 'readwrite').add(goal));
        },

        update: function(goal) {
            goal.updatedAt = new Date().toISOString();
            return promisify(getStore('savingsGoals', 'readwrite').put(goal));
        },

        remove: function(id) {
            return promisify(getStore('savingsGoals', 'readwrite').delete(id));
        }
    };

    // ── EMIs & Recurring Bills ───────────────────────────────

    const emis = {
        getAll: function() {
            return promisify(getStore('emis').getAll());
        },

        getById: function(id) {
            return promisify(getStore('emis').get(id));
        },

        create: function(data) {
            var now = new Date().toISOString();
            var emi = {
                name: data.name,
                lender: data.lender || '',
                principal: parseFloat(data.principal) || 0,
                interestRate: parseFloat(data.interestRate) || 0,
                tenureMonths: parseInt(data.tenureMonths, 10) || 12,
                emiAmount: parseFloat(data.emiAmount) || 0,
                dueDay: parseInt(data.dueDay, 10) || 5,
                paidMonths: parseInt(data.paidMonths, 10) || 0,
                startDate: data.startDate || '',
                category: data.category || 'EMI / Loan',
                lastPaidMonth: data.lastPaidMonth || '',
                autoNotify: data.autoNotify !== false,
                createdAt: now,
                updatedAt: now
            };
            return promisify(getStore('emis', 'readwrite').add(emi));
        },

        update: function(emi) {
            emi.updatedAt = new Date().toISOString();
            return promisify(getStore('emis', 'readwrite').put(emi));
        },

        remove: function(id) {
            return promisify(getStore('emis', 'readwrite').delete(id));
        }
    };

    // ── Category Budgets ─────────────────────────────────────

    const budgets = {
        getAll: function() {
            return promisify(getStore('budgets').getAll());
        },

        getByCategory: async function(category) {
            var all = await this.getAll();
            return all.find(function(b) { return b.category === category; }) || null;
        },

        set: async function(category, monthlyLimit) {
            var existing = await this.getByCategory(category);
            var limit = parseFloat(monthlyLimit) || 0;
            if (existing) {
                if (limit <= 0) {
                    return this.remove(existing.id);
                }
                existing.monthlyLimit = limit;
                existing.updatedAt = new Date().toISOString();
                return promisify(getStore('budgets', 'readwrite').put(existing));
            }
            if (limit <= 0) return null;
            return promisify(getStore('budgets', 'readwrite').add({
                category: category,
                monthlyLimit: limit,
                updatedAt: new Date().toISOString()
            }));
        },

        remove: function(id) {
            return promisify(getStore('budgets', 'readwrite').delete(id));
        }
    };

    // ── Notifications ────────────────────────────────────────

    const notifications = {
        getAll: async function() {
            var all = await promisify(getStore('notifications').getAll());
            all.sort(function(a, b) {
                return (b.createdAt || '').localeCompare(a.createdAt || '');
            });
            return all;
        },

        findByKey: async function(key) {
            if (!key) return null;
            var all = await promisify(getStore('notifications').getAll());
            return all.find(function(n) { return n.key === key; }) || null;
        },

        create: function(data) {
            var record = {
                key: data.key || '',
                title: data.title || 'Notification',
                message: data.message || '',
                type: data.type || 'system',
                severity: data.severity || 'info',
                read: false,
                actionView: data.actionView || '',
                createdAt: data.createdAt || new Date().toISOString()
            };
            return promisify(getStore('notifications', 'readwrite').add(record));
        },

        markRead: async function(id) {
            var item = await promisify(getStore('notifications').get(id));
            if (item && !item.read) {
                item.read = true;
                return promisify(getStore('notifications', 'readwrite').put(item));
            }
        },

        markAllRead: async function() {
            var all = await promisify(getStore('notifications').getAll());
            var store = getStore('notifications', 'readwrite');
            for (var i = 0; i < all.length; i++) {
                if (!all[i].read) {
                    all[i].read = true;
                    store.put(all[i]);
                }
            }
        },

        remove: function(id) {
            return promisify(getStore('notifications', 'readwrite').delete(id));
        },

        clear: function() {
            return promisify(getStore('notifications', 'readwrite').clear());
        }
    };

    // ── Seed Defaults ────────────────────────────────────────

    async function seedDefaults() {
        // Default account
        var existingAccounts = await accounts.getAll();
        if (existingAccounts.length === 0) {
            await accounts.create({
                name: 'Cash Book',
                openingBalance: 0,
                isDefault: true
            });
        }

        // Default categories
        var existingCategories = await categories.getAll();
        if (existingCategories.length === 0) {
            var defaults = [
                // Cash In categories
                { name: 'Salary', type: 'cashIn' },
                { name: 'Business', type: 'cashIn' },
                { name: 'Investment', type: 'cashIn' },
                { name: 'Interest', type: 'cashIn' },
                { name: 'Savings Withdrawal', type: 'cashIn' },
                { name: 'Gift Received', type: 'cashIn' },
                { name: 'Other Income', type: 'cashIn' },
                // Cash Out categories
                { name: 'Food', type: 'cashOut' },
                { name: 'Tea', type: 'cashOut' },
                { name: 'Milk', type: 'cashOut' },
                { name: 'Grocery', type: 'cashOut' },
                { name: 'Vegetables', type: 'cashOut' },
                { name: 'Snacks', type: 'cashOut' },
                { name: 'Breakfast', type: 'cashOut' },
                { name: 'Transport', type: 'cashOut' },
                { name: 'Taxi', type: 'cashOut' },
                { name: 'Utilities', type: 'cashOut' },
                { name: 'Electricity', type: 'cashOut' },
                { name: 'Rent', type: 'cashOut' },
                { name: 'EMI / Loan', type: 'cashOut' },
                { name: 'Savings Deposit', type: 'cashOut' },
                { name: 'Shopping', type: 'cashOut' },
                { name: 'Stationery', type: 'cashOut' },
                { name: 'Entertainment', type: 'cashOut' },
                { name: 'Movie', type: 'cashOut' },
                { name: 'Health', type: 'cashOut' },
                { name: 'Education', type: 'cashOut' },
                { name: 'School fees', type: 'cashOut' },
                { name: 'Cold drinks', type: 'cashOut' },
                { name: 'Other Expense', type: 'cashOut' }
            ];

            for (var i = 0; i < defaults.length; i++) {
                await categories.create(defaults[i]);
            }
        } else {
            // Ensure new finance categories exist on upgraded databases
            await categories.create({ name: 'EMI / Loan', type: 'cashOut' });
            await categories.create({ name: 'Savings Deposit', type: 'cashOut' });
            await categories.create({ name: 'Savings Withdrawal', type: 'cashIn' });
        }

        // Default settings
        if (await settings.get('darkMode') === null) {
            await settings.set('darkMode', false);
        }
        if (await settings.get('sortOrder') === null) {
            await settings.set('sortOrder', 'desc');
        }
        if (await settings.get('currency') === null) {
            await settings.set('currency', APP_CONFIG.CURRENCY_SYMBOL);
        }
        if (await settings.get('lowBalanceThreshold') === null) {
            await settings.set('lowBalanceThreshold', 2000);
        }
        if (await settings.get('browserAlerts') === null) {
            await settings.set('browserAlerts', false);
        }
        if (await settings.get('welcomedV2') === null) {
            await settings.set('welcomedV2', true);
            await notifications.create({
                key: 'welcome-v2',
                title: 'Welcome to Fibbl Pro',
                message: 'Track cash flow, set savings goals, manage EMIs, and get smart payment alerts — all privately offline.',
                type: 'system',
                severity: 'info',
                actionView: 'transactions'
            });
        }
    }

    // ── Bulk operations (for backup/restore) ─────────────────

    async function exportAll() {
        return {
            accounts: await accounts.getAll(),
            transactions: await transactions.getAll(),
            categories: await categories.getAll(),
            settings: await settings.getAll(),
            savingsGoals: await savingsGoals.getAll(),
            emis: await emis.getAll(),
            budgets: await budgets.getAll(),
            notifications: await notifications.getAll(),
            exportDate: new Date().toISOString(),
            appVersion: '2.0.0'
        };
    }

    async function importAll(data) {
        var storeNames = ['accounts', 'transactions', 'categories', 'settings', 'savingsGoals', 'emis', 'budgets', 'notifications'];
        for (var s = 0; s < storeNames.length; s++) {
            await promisify(getStore(storeNames[s], 'readwrite').clear());
        }

        var addMany = async function(storeName, items, ignoreErrors) {
            if (!items || !items.length) return;
            for (var i = 0; i < items.length; i++) {
                try {
                    await promisify(getStore(storeName, 'readwrite').put(items[i]));
                } catch (e) {
                    if (!ignoreErrors) throw e;
                }
            }
        };

        await addMany('accounts', data.accounts, false);
        await addMany('transactions', data.transactions, false);
        await addMany('categories', data.categories, true);
        await addMany('settings', data.settings, true);
        await addMany('savingsGoals', data.savingsGoals, true);
        await addMany('emis', data.emis, true);
        await addMany('budgets', data.budgets, true);
        await addMany('notifications', data.notifications, true);
    }

    async function clearAll() {
        var storeNames = ['accounts', 'transactions', 'categories', 'settings', 'savingsGoals', 'emis', 'budgets', 'notifications'];
        for (var i = 0; i < storeNames.length; i++) {
            await promisify(getStore(storeNames[i], 'readwrite').clear());
        }
    }

    return {
        accounts: accounts,
        transactions: transactions,
        categories: categories,
        settings: settings,
        savingsGoals: savingsGoals,
        emis: emis,
        budgets: budgets,
        notifications: notifications,
        seedDefaults: seedDefaults,
        exportAll: exportAll,
        importAll: importAll,
        clearAll: clearAll
    };
})();
