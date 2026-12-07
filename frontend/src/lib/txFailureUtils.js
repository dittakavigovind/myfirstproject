const REASON_LABELS = {
    payment_timed_out: { headline: 'Customer Timeout (Drop-off)', tone: 'amber' },
    payment_cancelled: { headline: 'User Cancelled Payment', tone: 'red' },
    user_cancelled_checkout: { headline: 'User Cancelled Checkout', tone: 'red' },
    checkout_abandoned: { headline: 'Checkout Abandoned', tone: 'slate' },
    signature_mismatch: { headline: 'Signature Verification Failed', tone: 'red' },
    insufficient_funds: { headline: 'Insufficient Funds', tone: 'red' },
    incorrect_pin: { headline: 'Incorrect UPI / Card PIN', tone: 'red' },
    debit_declined: { headline: 'Bank Declined Debit', tone: 'red' },
    bank_technical_error: { headline: 'Bank Technical Error', tone: 'red' },
    payment_failed: { headline: 'Payment Failed', tone: 'red' }
};

/**
 * Normalizes Razorpay / checkout failure or pending details for UI display.
 * Returns null for successful transactions.
 */
export function getTxFailureSummary(tx) {
    if (!tx || tx.status === 'success') return null;

    const fd = tx.failureDetails || {};
    const desc = String(tx.description || '');
    const descLower = desc.toLowerCase();
    const hasStoredReason = Boolean(
        fd.reason || fd.source || fd.step || fd.description || fd.code
    );

    if (hasStoredReason) {
        const mapped = fd.reason ? REASON_LABELS[fd.reason] : null;
        let headline = mapped?.headline;
        let tone = mapped?.tone || 'red';

        if (!headline) {
            if (fd.source === 'bank') {
                headline = 'Bank / Issuer Declined';
            } else if (fd.source === 'gateway') {
                headline = 'Payment Gateway Error';
            } else if (fd.source === 'customer') {
                headline = 'Customer Drop-off / Error';
                tone = 'amber';
            } else {
                headline = tx.status === 'pending' ? 'Pending in Razorpay' : 'Payment Failed';
            }
        }

        return {
            headline,
            tone,
            source: fd.source || null,
            step: fd.step || null,
            reason: fd.reason || null,
            code: fd.code || null,
            message: fd.description || desc || 'Payment did not complete.',
            attemptCount: fd.attemptCount ?? null,
            hasStoredDetails: true,
            needsSync: false
        };
    }

    const canSync = Boolean(tx.orderId || tx.paymentId);

    if (descLower.includes('cancelled')) {
        return {
            headline: 'User Cancelled Checkout',
            tone: 'red',
            source: 'customer',
            step: 'checkout_modal',
            reason: 'user_cancelled_checkout',
            code: null,
            message: canSync
                ? 'Customer cancelled or closed checkout. Click Check/Sync to verify if a Razorpay attempt was created.'
                : 'Customer cancelled or closed the checkout modal.',
            attemptCount: null,
            hasStoredDetails: false,
            needsSync: canSync
        };
    }

    if (descLower.includes('abandoned') || descLower.includes('expired')) {
        return {
            headline: 'Checkout Abandoned',
            tone: 'slate',
            source: 'customer',
            step: 'checkout_initiation',
            reason: 'checkout_abandoned',
            code: null,
            message: 'Customer opened checkout and left without attempting payment (expired after 30m).',
            attemptCount: 0,
            hasStoredDetails: false,
            needsSync: false
        };
    }

    if (descLower.includes('all attempts failed')) {
        return {
            headline: 'Failed in Razorpay',
            tone: 'red',
            source: null,
            step: null,
            reason: null,
            code: null,
            message: 'All payment attempt(s) failed in Razorpay. Click Check/Sync to fetch the exact source, step, and reason.',
            attemptCount: null,
            hasStoredDetails: false,
            needsSync: canSync
        };
    }

    if (tx.status === 'pending') {
        return {
            headline: 'Pending Payment',
            tone: 'amber',
            source: null,
            step: null,
            reason: null,
            code: null,
            message: canSync
                ? 'Order created; awaiting completion or webhook. Click Check/Sync to inspect live Razorpay status.'
                : 'Transaction is currently pending.',
            attemptCount: null,
            hasStoredDetails: false,
            needsSync: canSync
        };
    }

    return {
        headline: 'Payment Failed',
        tone: 'red',
        source: null,
        step: null,
        reason: null,
        code: null,
        message: canSync
            ? `${desc || 'Transaction failed.'} Click Check/Sync to fetch Razorpay details.`
            : desc || 'Transaction failed.',
        attemptCount: null,
        hasStoredDetails: false,
        needsSync: canSync
    };
}

/**
 * Returns display label and styling metadata for the amount badge next to recharge amounts.
 */
export function getRechargeAmountMeta(status, theme = 'dark') {
    if (status === 'success') {
        return {
            label: 'Paid',
            amountClass: theme === 'dark' ? 'text-emerald-400' : 'text-emerald-600',
            badgeClass: theme === 'dark' ? 'text-emerald-400/90' : 'text-emerald-700'
        };
    }
    if (status === 'pending') {
        return {
            label: 'Pending',
            amountClass: theme === 'dark' ? 'text-amber-400' : 'text-amber-600',
            badgeClass: theme === 'dark' ? 'text-amber-400/90' : 'text-amber-700'
        };
    }
    return {
        label: 'Unpaid',
        amountClass: theme === 'dark' ? 'text-red-400' : 'text-red-500',
        badgeClass: theme === 'dark' ? 'text-red-400/90' : 'text-red-600'
    };
}
