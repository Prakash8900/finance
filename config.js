/**
 * Fibbl - Cash Book Application Configuration
 *
 * Modify these values to customize the application.
 * GOOGLE_CLIENT_ID: Leave empty if Google Drive backup is not needed.
 */
const APP_CONFIG = {
    GOOGLE_CLIENT_ID: '',
    CURRENCY_SYMBOL: '₹',
    APP_NAME: 'Fibbl',
    DB_NAME: 'FibblDB',
    DB_VERSION: 2,

    // Play Store & legal links
    PRIVACY_POLICY_URL: './privacy-policy.html',
    SUPPORT_EMAIL: 'support@fibbl.app',

    // Fibbl Pro / Monetization configuration
    // Keep ENABLED: false until your Play Store Billing or payment gateway link is ready.
    MONETIZATION: {
        ENABLED: false,
        FREE_PDF_IMPORTS_PER_MONTH: 3,
        FREE_MAX_ACCOUNTS: 2,
        PAYMENT_LINK_URL: '', // Optional real Razorpay / Stripe / payment page URL
        PLANS: {
            monthly: {
                id: 'fibbl_pro_monthly',
                label: 'Monthly',
                price: 49,
                period: '/month',
                badge: ''
            },
            yearly: {
                id: 'fibbl_pro_yearly',
                label: 'Yearly',
                price: 399,
                period: '/year',
                badge: 'Best Value · Save 32%'
            },
            lifetime: {
                id: 'fibbl_pro_lifetime',
                label: 'Lifetime',
                price: 499,
                period: 'one-time',
                badge: 'Pay Once'
            }
        }
    }
};
