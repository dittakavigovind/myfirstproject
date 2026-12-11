const User = require('../models/User');
const Transaction = require('../models/Transaction');
const RechargePlan = require('../models/RechargePlan');
const PricingConfig = require('../models/PricingConfig');
const Razorpay = require('razorpay');
const crypto = require('crypto');

// Initialize Razorpay
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

exports.getWalletBalance = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        res.status(200).json({ success: true, balance: user.walletBalance });
    } catch (error) {
        console.error('Get Balance Error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

exports.addMoney = async (req, res) => {
    const { amount: customAmount, planId } = req.body;
    
    let amount = customAmount ? parseFloat(customAmount) : 0;
    let bonusAmount = 0;

    try {
        if (planId) {
            const plan = await RechargePlan.findById(planId);
            if (!plan || !plan.isActive) {
                return res.status(400).json({ success: false, message: 'Invalid or inactive recharge plan' });
            }
            amount = plan.amount;
            bonusAmount = plan.bonus || 0;
        }

        if (!amount || amount <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid amount' });
        }

        const config = await PricingConfig.findOne() || {};
        const isGstEnabled = config.gst?.enabled === true;
        const gstPercentage = config.gst?.percentage || 18;

        const gstAmount = isGstEnabled ? (amount * (gstPercentage / 100)) : 0;
        const totalAmount = amount + gstAmount;

        // Create Razorpay Order
        const options = {
            amount: Math.round(totalAmount * 100), // Amount in paise
            currency: "INR",
            receipt: `receipt_${Date.now()}`
        };

        const order = await razorpay.orders.create(options);

        // Create a Pending Transaction
        const transaction = await Transaction.create({
            user: req.user.id,
            amount: amount,
            gstAmount: gstAmount,
            totalAmount: totalAmount,
            bonusAmount: bonusAmount,
            type: 'credit',
            status: 'pending',
            description: 'Wallet Recharge - Pending',
            referenceModel: 'Recharge',
            orderId: order.id
        });

        res.status(200).json({
            success: true,
            order_id: order.id,
            amount: amount,
            gstAmount: gstAmount,
            totalAmount: totalAmount,
            bonusAmount: bonusAmount,
            currency: "INR",
            key_id: process.env.RAZORPAY_KEY_ID,
            transactionId: transaction._id
        });

    } catch (error) {
        console.error('Add Money (Create Order) Error:', error);
        res.status(500).json({ success: false, message: 'Server error creating order' });
    }
};

exports.verifyPayment = async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount } = req.body;

        const body = razorpay_order_id + "|" + razorpay_payment_id;

        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(body.toString())
            .digest('hex');

        if (expectedSignature === razorpay_signature) {

            // Payment Success - Update Transaction & User Balance

            // 1. Find the pending transaction
            const transaction = await Transaction.findOne({ orderId: razorpay_order_id });

            if (!transaction) {
                return res.status(404).json({ success: false, message: 'Transaction not found' });
            }

            if (transaction.status === 'success') {
                return res.status(200).json({ success: true, message: 'Payment already verified' });
            }

            // 2. Fetch Payment Method & Details from Razorpay if available
            let paymentMethod = req.body.paymentMethod || null;
            try {
                const payment = await razorpay.payments.fetch(razorpay_payment_id);
                if (payment && payment.method) {
                    paymentMethod = payment.method;
                }
            } catch (fetchErr) {
                console.warn('Could not fetch payment method from Razorpay:', fetchErr.message);
            }

            // 3. Update Transaction
            transaction.status = 'success';
            transaction.paymentId = razorpay_payment_id;
            if (paymentMethod) {
                transaction.paymentMethod = paymentMethod;
            }
            transaction.description = 'Wallet Recharge - Success';
            transaction.failureDetails = undefined;
            await transaction.save();

            // 4. Update User Balance
            const user = await User.findByIdAndUpdate(
                req.user.id,
                { $inc: { walletBalance: transaction.amount + (transaction.bonusAmount || 0) } },
                { new: true }
            );

            res.status(200).json({
                success: true,
                message: 'Payment verified and wallet updated',
                balance: user.walletBalance
            });

        } else {
            // Signature Mismatch
            await Transaction.findOneAndUpdate(
                { orderId: razorpay_order_id },
                {
                    status: 'failed',
                    description: 'Wallet Recharge - Failed (Signature Mismatch)',
                    failureDetails: {
                        code: 'SIGNATURE_MISMATCH',
                        source: 'internal',
                        step: 'signature_verification',
                        reason: 'signature_mismatch',
                        description: 'Razorpay payment signature verification failed.',
                        attemptCount: 1
                    }
                }
            );
            res.status(400).json({ success: false, message: 'Invalid signature' });
        }

    } catch (error) {
        console.error('Verify Payment Error:', error);
        res.status(500).json({ success: false, message: 'Server verification error' });
    }
};

exports.cancelPayment = async (req, res) => {
    try {
        const { order_id, code, source, step, reason, description } = req.body;

        if (!order_id) {
            return res.status(400).json({ success: false, message: 'Order ID is required' });
        }

        const transaction = await Transaction.findOne({ orderId: order_id });

        if (!transaction) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }

        if (transaction.status === 'success') {
            return res.status(400).json({ success: false, message: 'Payment already successful, cannot cancel' });
        }

        transaction.status = 'failed';
        transaction.description = 'Wallet Recharge - Cancelled';
        transaction.failureDetails = {
            code: code || null,
            source: source || 'customer',
            step: step || 'checkout_modal',
            reason: reason || 'user_cancelled_checkout',
            description: description || 'Customer cancelled or closed Razorpay checkout.',
            attemptCount: transaction.failureDetails?.attemptCount ?? null
        };
        await transaction.save();

        res.status(200).json({ success: true, message: 'Payment cancelled successfully' });
    } catch (error) {
        console.error('Cancel Payment Error:', error);
        res.status(500).json({ success: false, message: 'Server error cancelling payment' });
    }
};

exports.getTransactions = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const [rawTransactions, total] = await Promise.all([
            Transaction.find({ user: req.user.id })
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Transaction.countDocuments({ user: req.user.id })
        ]);

        // Populate Session details safely only for Session transactions (avoids MissingSchemaError on refPath)
        const sessionIds = rawTransactions
            .filter(tx => tx.referenceModel === 'Session' && tx.referenceId)
            .map(tx => tx.referenceId);

        let sessionMap = new Map();
        if (sessionIds.length > 0) {
            const Session = require('../models/Session');
            const sessions = await Session.find({ _id: { $in: sessionIds } })
                .select('roomId sessionType astrologerId userId')
                .populate('astrologerId', 'displayName')
                .populate('userId', 'name displayName')
                .lean();
            sessionMap = new Map(sessions.map(s => [s._id.toString(), s]));
        }

        const transactions = rawTransactions.map(tx => {
            if (tx.referenceModel === 'Session' && tx.referenceId) {
                const sessionDoc = sessionMap.get(tx.referenceId.toString());
                if (sessionDoc) {
                    return { ...tx, referenceId: sessionDoc };
                }
            }
            return tx;
        });

        res.status(200).json({
            success: true,
            transactions,
            pagination: {
                total,
                page,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Get Transactions Error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};
