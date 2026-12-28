const BillingService = require('../services/BillingService');
const WalletService = require('../services/walletService');
const Transaction = require('../models/Transaction');
const crypto = require('crypto');
const { extractRazorpayFailureDetails } = require('../utils/razorpayUtils');

/**
 * Agora NCS Webhook Handler
 * Documentation: https://docs.agora.io/en/Agora%20Platform/ncs_webhook
 */
exports.handleAgoraWebhook = async (req, res) => {
    try {
        const signature = req.headers['agora-signature'];
        const body = req.body;

        // TODO: Validate Signature in Production
        // const isValid = verifyAgoraSignature(signature, body);
        // if (!isValid) return res.status(401).send('Invalid Signature');


        const { noticeId, productId, eventType, payload } = body;
        const { channelName, uid } = payload;

        // Agora UIDs are integers. We need to map them to Role/User if possible.
        // Convention: Astrologer UID might be specific, or we look up session by Channel Name.
        // Assuming Channel Name == Unique Session ID or contains it.

        switch (eventType) {
            case 103: // Broadcaster Joined Channel
                // In 1-on-1, Astrologer is usually a Broadcaster
                await BillingService.startBilling(channelName);
                break;

            case 104: // Broadcaster Left Channel
                // If it was the Astrologer, end session
                // We treat any broadcaster leaving as a potential end trigger in 1-on-1
                await BillingService.endSession(channelName, 'astro_left');
                break;

            case 106: // Audience Left Channel (User)
                // If the user was audience
                await BillingService.endSession(channelName, 'user_left');
                break;

            case 105: // Audience Joined
                // Optional: Log user join time for analytics
                break;

            default:
            // console.log('Unhandled Event:', eventType);
        }

        res.status(200).json({ msg: 'Received' });

    } catch (error) {
        console.error('Webhook Error:', error);
        res.status(500).send('Server Error');
    }
};

/**
 * Razorpay Webhook Handler
 */
exports.handleRazorpayWebhook = async (req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        const signature = req.headers['x-razorpay-signature'];
        
        // Validate signature using raw body
        const expectedSignature = crypto.createHmac('sha256', secret)
            .update(req.rawBody || JSON.stringify(req.body))
            .digest('hex');

        if (expectedSignature !== signature) {
            return res.status(400).send('Invalid Signature');
        }

        const event = req.body.event;
        const payload = req.body.payload.payment.entity;

        if (event === 'payment.captured') {
            const orderId = payload.order_id;
            const paymentId = payload.id;
            const method = payload.method;
            
            // Check if transaction exists and is pending
            const transaction = await Transaction.findOne({ orderId });
            
            if (transaction && transaction.status === 'pending') {
                const User = require('../models/User');

                // Fulfill payment without creating a duplicate transaction
                transaction.status = 'success';
                transaction.paymentId = paymentId;
                if (method) {
                    transaction.paymentMethod = method;
                }
                transaction.description = 'Wallet Recharge via Hook';
                transaction.failureDetails = undefined;
                await transaction.save();

                await User.findByIdAndUpdate(
                    transaction.user,
                    { $inc: { walletBalance: transaction.amount + (transaction.bonusAmount || 0) } }
                );

                console.log(`[Webhook] Razorpay Payment Captured & Wallet Credited: ${paymentId}`);
            }
        } else if (event === 'payment.failed') {
            const orderId = payload.order_id;
            const transaction = await Transaction.findOne({ orderId });
            if (transaction && transaction.status !== 'success') {
                if (transaction.status === 'pending') {
                    transaction.status = 'failed';
                    transaction.description = 'Payment Failed via Webhook';
                }
                if (payload.id) {
                    transaction.paymentId = payload.id;
                }
                if (payload.method) {
                    transaction.paymentMethod = payload.method;
                }
                const failureDetails = extractRazorpayFailureDetails(payload);
                if (failureDetails) {
                    transaction.failureDetails = failureDetails;
                }
                await transaction.save();
            }
        }

        res.status(200).json({ status: 'ok' });
    } catch (error) {
        console.error('Razorpay Webhook Error:', error);
        res.status(500).send('Server Error');
    }
};

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET)
 */
exports.verifyWhatsappWebhook = (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const expectedToken = process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    if (!expectedToken) {
        console.warn('[WHATSAPP WEBHOOK] META_WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.');
        return res.status(500).send('Webhook verify token not configured');
    }

    if (mode === 'subscribe' && token === expectedToken) {
        console.log('[WHATSAPP WEBHOOK] Verification succeeded.');
        return res.status(200).send(challenge);
    }

    console.warn('[WHATSAPP WEBHOOK] Verification failed (invalid token or mode).');
    return res.sendStatus(403);
};

function verifyMetaWebhookSignature(req) {
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) return true; // Optional: only enforce when META_APP_SECRET is set

    const signatureHeader = req.headers['x-hub-signature-256'];
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
        return false;
    }

    const receivedHash = signatureHeader.slice('sha256='.length);
    const expectedHash = crypto
        .createHmac('sha256', appSecret)
        .update(req.rawBody || JSON.stringify(req.body))
        .digest('hex');

    try {
        const a = Buffer.from(receivedHash, 'hex');
        const b = Buffer.from(expectedHash, 'hex');
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    } catch {
        return false;
    }
}

function parseInboundMetaMessage(msg) {
    const type = msg?.type || 'unknown';
    let body = '';
    let mediaId = null;
    let mediaMimeType = null;

    switch (type) {
        case 'text':
            body = msg.text?.body || '';
            break;
        case 'button':
            body = msg.button?.text || msg.button?.payload || '[Button Reply]';
            break;
        case 'interactive':
            body =
                msg.interactive?.button_reply?.title ||
                msg.interactive?.list_reply?.title ||
                msg.interactive?.list_reply?.description ||
                '[Interactive Reply]';
            break;
        case 'image':
            mediaId = msg.image?.id || null;
            mediaMimeType = msg.image?.mime_type || null;
            body = msg.image?.caption || '[Image]';
            break;
        case 'audio':
            mediaId = msg.audio?.id || null;
            mediaMimeType = msg.audio?.mime_type || null;
            body = '[Audio message]';
            break;
        case 'video':
            mediaId = msg.video?.id || null;
            mediaMimeType = msg.video?.mime_type || null;
            body = msg.video?.caption || '[Video]';
            break;
        case 'document':
            mediaId = msg.document?.id || null;
            mediaMimeType = msg.document?.mime_type || null;
            body = msg.document?.caption || msg.document?.filename || '[Document]';
            break;
        case 'sticker':
            mediaId = msg.sticker?.id || null;
            mediaMimeType = msg.sticker?.mime_type || null;
            body = '[Sticker]';
            break;
        case 'location':
            body = `[Location: ${msg.location?.name || ''} ${msg.location?.latitude ?? ''}, ${msg.location?.longitude ?? ''}]`.trim();
            break;
        case 'reaction':
            body = `Reacted: ${msg.reaction?.emoji || ''}`.trim();
            break;
        default:
            body = `[${type} message]`;
    }

    const allowedTypes = new Set(['text', 'template', 'image', 'audio', 'video', 'document', 'button', 'interactive', 'location', 'reaction', 'sticker', 'unknown']);
    return {
        type: allowedTypes.has(type) ? type : 'unknown',
        body,
        mediaId,
        mediaMimeType
    };
}

/**
 * Meta WhatsApp Cloud API Webhook Events Handler (POST)
 * Captures inbound customer replies and outbound message delivery/read/failure statuses.
 */
exports.handleWhatsappWebhook = async (req, res) => {
    try {
        if (!verifyMetaWebhookSignature(req)) {
            console.warn('[WHATSAPP WEBHOOK] Invalid X-Hub-Signature-256.');
            return res.sendStatus(401);
        }

        const payload = req.body;
        if (!payload || payload.object !== 'whatsapp_business_account') {
            return res.sendStatus(200);
        }

        // Acknowledge Meta immediately to prevent retries on slow DB operations
        res.status(200).json({ status: 'ok' });

        const WhatsappMessage = require('../models/WhatsappMessage');
        const whatsappService = require('../services/whatsappService');
        const STATUS_RANK = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

        const entries = Array.isArray(payload.entry) ? payload.entry : [];
        for (const entry of entries) {
            const changes = Array.isArray(entry.changes) ? entry.changes : [];
            for (const change of changes) {
                const value = change?.value || {};
                const contactsMap = new Map();
                for (const contact of (value.contacts || [])) {
                    if (contact?.wa_id) {
                        contactsMap.set(contact.wa_id, contact.profile?.name || '');
                    }
                }

                // 1. Outbound message delivery/read/failure statuses
                for (const statusObj of (value.statuses || [])) {
                    const waId = statusObj?.id;
                    const newStatus = statusObj?.status;
                    if (!waId || !newStatus) continue;

                    const allowedStatuses = new Set(['sent', 'delivered', 'read', 'failed']);
                    if (!allowedStatuses.has(newStatus)) continue;

                    const existing = await WhatsappMessage.findOne({ waMessageId: waId }).select('status');
                    if (existing) {
                        const currentRank = STATUS_RANK[existing.status] ?? 0;
                        const nextRank = STATUS_RANK[newStatus] ?? 0;
                        // Avoid downgrading read -> delivered -> sent
                        if (newStatus === 'failed' || nextRank >= currentRank) {
                            const update = { status: newStatus };
                            if (newStatus === 'failed' && Array.isArray(statusObj.errors) && statusObj.errors.length > 0) {
                                update.errorCode = String(statusObj.errors[0].code || '');
                                update.errorMessage = statusObj.errors[0].title || statusObj.errors[0].message || 'Delivery failed';
                            }
                            await WhatsappMessage.updateOne({ waMessageId: waId }, { $set: update });
                        }
                    } else if (statusObj.recipient_id) {
                        const normalized = whatsappService.normalizeWhatsappPhone(statusObj.recipient_id);
                        if (normalized) {
                            const userId = await whatsappService.findUserIdByPhone(normalized);
                            await WhatsappMessage.updateOne(
                                { waMessageId: waId },
                                {
                                    $setOnInsert: {
                                        waMessageId: waId,
                                        phone: normalized,
                                        user: userId,
                                        direction: 'outbound',
                                        category: statusObj.pricing?.category === 'marketing' ? 'marketing' : (statusObj.pricing?.category === 'authentication' ? 'authentication' : 'utility'),
                                        type: 'template',
                                        provider: 'meta',
                                        body: 'WhatsApp message',
                                        isReadByAdmin: true,
                                        timestamp: statusObj.timestamp ? new Date(Number(statusObj.timestamp) * 1000) : new Date()
                                    },
                                    $set: {
                                        status: newStatus,
                                        ...(newStatus === 'failed' && statusObj.errors?.[0]
                                            ? {
                                                errorCode: String(statusObj.errors[0].code || ''),
                                                errorMessage: statusObj.errors[0].title || statusObj.errors[0].message || 'Delivery failed'
                                            }
                                            : {})
                                    }
                                },
                                { upsert: true }
                            );
                        }
                    }
                }

                // 2. Inbound replies from users
                for (const msg of (value.messages || [])) {
                    const waId = msg?.id;
                    const fromRaw = msg?.from;
                    if (!fromRaw) continue;

                    const normalizedPhone = whatsappService.normalizeWhatsappPhone(fromRaw);
                    if (!normalizedPhone) continue;

                    // Deduplicate retried webhook deliveries
                    if (waId) {
                        const exists = await WhatsappMessage.exists({ waMessageId: waId });
                        if (exists) continue;
                    }

                    const parsed = parseInboundMetaMessage(msg);
                    const userId = await whatsappService.findUserIdByPhone(normalizedPhone);
                    const contactName = contactsMap.get(fromRaw) || '';
                    const msgTimestamp = msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : new Date();

                    await WhatsappMessage.create({
                        waMessageId: waId || undefined,
                        phone: normalizedPhone,
                        contactName,
                        user: userId,
                        direction: 'inbound',
                        category: 'service',
                        type: parsed.type,
                        provider: 'meta',
                        body: parsed.body,
                        mediaId: parsed.mediaId,
                        mediaMimeType: parsed.mediaMimeType,
                        replyToWaMessageId: msg.context?.id || null,
                        status: 'received',
                        isReadByAdmin: false,
                        timestamp: msgTimestamp,
                        metadata: {
                            rawContextFrom: msg.context?.from || null
                        }
                    });

                    console.log(`[WHATSAPP WEBHOOK] Saved inbound ${parsed.type} from ${normalizedPhone}`);
                }
            }
        }
    } catch (error) {
        console.error('[WHATSAPP WEBHOOK] Error processing payload:', error);
        if (!res.headersSent) {
            res.sendStatus(500);
        }
    }
};
