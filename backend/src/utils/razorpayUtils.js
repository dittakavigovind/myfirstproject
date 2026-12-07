/**
 * Extracts structured Razorpay failure metadata from a payment object.
 * Returns null if no error/failure fields are present.
 */
function extractRazorpayFailureDetails(payment, attemptCount = null) {
    if (!payment) return null;

    const details = {
        code: payment.error_code || null,
        source: payment.error_source || null,
        step: payment.error_step || null,
        reason: payment.error_reason || null,
        description: payment.error_description || null,
        attemptCount: attemptCount != null ? attemptCount : null
    };

    const hasValue = Object.values(details).some(
        (v) => v !== null && v !== undefined && v !== ''
    );
    return hasValue ? details : null;
}

/**
 * Normalizes Razorpay payment details for API responses.
 */
function buildRazorpayInfo(payment) {
    if (!payment) return null;

    return {
        paymentId: payment.id,
        status: payment.status,
        method: payment.method || null,
        amount: payment.amount != null ? payment.amount / 100 : null,
        errorCode: payment.error_code || null,
        errorSource: payment.error_source || null,
        errorStep: payment.error_step || null,
        errorReason: payment.error_reason || null,
        errorDescription: payment.error_description || null
    };
}

/**
 * Compares existing Transaction.failureDetails against a new details object.
 */
function hasFailureDetailsChanged(existing, next) {
    const fields = ['code', 'source', 'step', 'reason', 'description', 'attemptCount'];
    if (!existing && !next) return false;
    if (!existing || !next) return true;
    return fields.some((f) => (existing[f] ?? null) !== (next[f] ?? null));
}

module.exports = {
    extractRazorpayFailureDetails,
    buildRazorpayInfo,
    hasFailureDetailsChanged
};
