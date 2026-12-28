const WhatsappMessage = require('../models/WhatsappMessage');
const User = require('../models/User');
const whatsappService = require('../services/whatsappService');

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function computeWindowInfo(lastInboundAt) {
    if (!lastInboundAt) {
        return { windowOpen: false, windowExpiresAt: null, lastInboundAt: null };
    }
    const lastMs = new Date(lastInboundAt).getTime();
    const expiresMs = lastMs + TWENTY_FOUR_HOURS_MS;
    return {
        windowOpen: Date.now() < expiresMs,
        windowExpiresAt: new Date(expiresMs).toISOString(),
        lastInboundAt: new Date(lastMs).toISOString()
    };
}

/**
 * GET /api/whatsapp/status
 * Provider configuration status (never exposes secret tokens/keys).
 */
exports.getStatus = async (req, res) => {
    try {
        const unreadCount = await WhatsappMessage.countDocuments({
            direction: 'inbound',
            isReadByAdmin: false
        });
        const totalInbound = await WhatsappMessage.countDocuments({ direction: 'inbound' });
        const totalOutbound = await WhatsappMessage.countDocuments({ direction: 'outbound' });

        res.json({
            success: true,
            status: whatsappService.getProviderStatus(),
            stats: { unreadCount, totalInbound, totalOutbound },
            webhookUrl: `${process.env.BACKEND_URL || 'https://api.way2astro.com'}/api/webhooks/whatsapp`
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] getStatus error:', err);
        res.status(500).json({ success: false, message: 'Failed to load WhatsApp status' });
    }
};

/**
 * GET /api/whatsapp/logs
 * Paginated flat log of all inbound and outbound WhatsApp messages with filters.
 */
exports.getMessageLogs = async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
        const search = String(req.query.search || '').trim();
        const direction = String(req.query.direction || '').trim().toLowerCase();
        const category = String(req.query.category || '').trim().toLowerCase();
        const status = String(req.query.status || '').trim().toLowerCase();
        const provider = String(req.query.provider || '').trim().toLowerCase();
        const from = req.query.from ? new Date(req.query.from) : null;
        const to = req.query.to ? new Date(req.query.to) : null;

        const filter = {};
        if (['inbound', 'outbound'].includes(direction)) filter.direction = direction;
        if (['authentication', 'utility', 'marketing', 'service'].includes(category)) filter.category = category;
        if (['received', 'queued', 'sent', 'delivered', 'read', 'failed'].includes(status)) filter.status = status;
        if (['meta', 'msg91'].includes(provider)) filter.provider = provider;

        if ((from && !Number.isNaN(from.getTime())) || (to && !Number.isNaN(to.getTime()))) {
            filter.timestamp = {};
            if (from && !Number.isNaN(from.getTime())) filter.timestamp.$gte = from;
            if (to && !Number.isNaN(to.getTime())) {
                // Include the full end date
                const endOfDay = new Date(to);
                if (String(req.query.to).length <= 10) {
                    endOfDay.setHours(23, 59, 59, 999);
                }
                filter.timestamp.$lte = endOfDay;
            }
        }

        if (search) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.$or = [
                { phone: { $regex: escaped, $options: 'i' } },
                { contactName: { $regex: escaped, $options: 'i' } },
                { body: { $regex: escaped, $options: 'i' } },
                { templateName: { $regex: escaped, $options: 'i' } },
                { errorMessage: { $regex: escaped, $options: 'i' } }
            ];
        }

        const [total, logs, summaryRows] = await Promise.all([
            WhatsappMessage.countDocuments(filter),
            WhatsappMessage.find(filter)
                .sort({ timestamp: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate('user', 'name email phone')
                .populate('sentBy', 'name email')
                .lean(),
            WhatsappMessage.aggregate([
                { $match: filter },
                { $group: { _id: '$status', count: { $sum: 1 } } }
            ])
        ]);

        const statusCounts = {};
        for (const row of summaryRows) {
            statusCounts[row._id] = row.count;
        }

        res.json({
            success: true,
            logs,
            total,
            page,
            limit,
            totalPages: Math.max(Math.ceil(total / limit), 1),
            statusCounts
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] getMessageLogs error:', err);
        res.status(500).json({ success: false, message: 'Failed to load WhatsApp logs' });
    }
};

/**
 * GET /api/whatsapp/templates
 * Lists templates directly from Meta WABA (if META_WHATSAPP_WABA_ID + token are configured).
 */
exports.getMetaTemplates = async (req, res) => {
    try {
        const result = await whatsappService.fetchMetaTemplates();
        if (!result.success) {
            return res.status(400).json(result);
        }
        res.json({ success: true, templates: result.templates });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] getMetaTemplates error:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch Meta templates' });
    }
};

/**
 * GET /api/whatsapp/conversations
 * Grouped conversation list ordered by most recent message.
 */
exports.getConversations = async (req, res) => {
    try {
        const search = String(req.query.search || '').trim();
        const unreadOnly = req.query.unreadOnly === 'true';
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);

        const matchStage = {};
        if (search) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            matchStage.$or = [
                { phone: { $regex: escaped, $options: 'i' } },
                { contactName: { $regex: escaped, $options: 'i' } },
                { body: { $regex: escaped, $options: 'i' } }
            ];
        }

        const pipeline = [
            { $match: matchStage },
            { $sort: { timestamp: -1 } },
            {
                $group: {
                    _id: '$phone',
                    lastMessage: { $first: '$body' },
                    lastDirection: { $first: '$direction' },
                    lastType: { $first: '$type' },
                    lastStatus: { $first: '$status' },
                    lastCategory: { $first: '$category' },
                    lastTemplateName: { $first: '$templateName' },
                    lastTimestamp: { $first: '$timestamp' },
                    lastInboundAt: {
                        $max: {
                            $cond: [{ $eq: ['$direction', 'inbound'] }, '$timestamp', null]
                        }
                    },
                    contactName: {
                        $max: {
                            $cond: [{ $ne: ['$contactName', ''] }, '$contactName', null]
                        }
                    },
                    userId: { $first: '$user' },
                    unreadCount: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$direction', 'inbound'] },
                                        { $eq: ['$isReadByAdmin', false] }
                                    ]
                                },
                                1,
                                0
                            ]
                        }
                    },
                    messageCount: { $sum: 1 }
                }
            }
        ];

        if (unreadOnly) {
            pipeline.push({ $match: { unreadCount: { $gt: 0 } } });
        }

        pipeline.push({ $sort: { lastTimestamp: -1 } });
        pipeline.push({ $limit: limit });

        const rows = await WhatsappMessage.aggregate(pipeline);

        const userIds = rows.map(r => r.userId).filter(Boolean);
        const usersMap = new Map();
        if (userIds.length > 0) {
            const users = await User.find({ _id: { $in: userIds } })
                .select('_id name email phone')
                .lean();
            for (const u of users) {
                usersMap.set(String(u._id), u);
            }
        }

        const conversations = rows.map(r => {
            const windowInfo = computeWindowInfo(r.lastInboundAt);
            const matchedUser = r.userId ? usersMap.get(String(r.userId)) || null : null;
            return {
                phone: r._id,
                contactName: r.contactName || (matchedUser?.name && matchedUser.name !== 'User' ? matchedUser.name : ''),
                user: matchedUser,
                lastMessage: r.lastMessage,
                lastDirection: r.lastDirection,
                lastType: r.lastType,
                lastStatus: r.lastStatus,
                lastCategory: r.lastCategory,
                lastTemplateName: r.lastTemplateName,
                lastTimestamp: r.lastTimestamp,
                unreadCount: r.unreadCount,
                messageCount: r.messageCount,
                ...windowInfo
            };
        });

        res.json({ success: true, conversations });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] getConversations error:', err);
        res.status(500).json({ success: false, message: 'Failed to load conversations' });
    }
};

/**
 * GET /api/whatsapp/conversations/:phone/messages
 * Full message history for a specific phone number.
 */
exports.getConversationMessages = async (req, res) => {
    try {
        const phone = whatsappService.normalizeWhatsappPhone(req.params.phone);
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Invalid phone number' });
        }

        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 150, 1), 500);
        const markRead = req.query.markRead !== 'false';

        const messages = await WhatsappMessage.find({ phone })
            .sort({ timestamp: -1 })
            .limit(limit)
            .populate('sentBy', 'name email')
            .lean();

        messages.reverse();

        if (markRead) {
            await WhatsappMessage.updateMany(
                { phone, direction: 'inbound', isReadByAdmin: false },
                { $set: { isReadByAdmin: true } }
            );
        }

        const lastInboundDoc = await WhatsappMessage.findOne({ phone, direction: 'inbound' })
            .sort({ timestamp: -1 })
            .select('timestamp contactName')
            .lean();

        const userId = await whatsappService.findUserIdByPhone(phone);
        const user = userId
            ? await User.findById(userId).select('_id name email phone role').lean()
            : null;

        res.json({
            success: true,
            phone,
            contactName: lastInboundDoc?.contactName || (user?.name && user.name !== 'User' ? user.name : ''),
            user,
            messages,
            ...computeWindowInfo(lastInboundDoc?.timestamp || null)
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] getConversationMessages error:', err);
        res.status(500).json({ success: false, message: 'Failed to load messages' });
    }
};

/**
 * POST /api/whatsapp/reply
 * Send a free-form WhatsApp reply to an inbound conversation within the 24-hour window.
 */
exports.sendReply = async (req, res) => {
    try {
        const { phone: rawPhone, message, replyToWaMessageId } = req.body || {};
        const phone = whatsappService.normalizeWhatsappPhone(rawPhone);
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Valid phone number is required' });
        }

        const text = String(message || '').trim();
        if (!text) {
            return res.status(400).json({ success: false, message: 'Message text is required' });
        }

        const lastInboundDoc = await WhatsappMessage.findOne({ phone, direction: 'inbound' })
            .sort({ timestamp: -1 })
            .select('timestamp')
            .lean();

        const { windowOpen } = computeWindowInfo(lastInboundDoc?.timestamp || null);
        if (!windowOpen) {
            return res.status(400).json({
                success: false,
                code: 'WINDOW_CLOSED',
                message: 'The 24-hour WhatsApp reply window is closed (or no inbound message was received from this number yet). Please send an approved template message instead.'
            });
        }

        const result = await whatsappService.sendTextMessage({
            toPhone: phone,
            text,
            replyToWaMessageId: replyToWaMessageId || null,
            sentBy: req.user?._id || null,
            category: 'service'
        });

        if (!result.success) {
            return res.status(502).json({
                success: false,
                message: result.error || 'Failed to send WhatsApp reply',
                errorCode: result.errorCode || null
            });
        }

        res.json({
            success: true,
            message: 'Reply sent via WhatsApp',
            waMessageId: result.waMessageId,
            provider: result.provider
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] sendReply error:', err);
        res.status(500).json({ success: false, message: 'Failed to send reply' });
    }
};

/**
 * POST /api/whatsapp/marketing/send
 * Admin-only endpoint to send a Marketing template to one or multiple recipients (max 100 per call).
 */
exports.sendMarketingTemplate = async (req, res) => {
    try {
        const {
            to,
            recipients,
            templateName,
            languageCode = 'en',
            headerText = null,
            headerImageUrl = null,
            bodyParams = [],
            buttonParams = [],
            buttonSubType = 'url',
            buttonIndex = '0',
            components = null
        } = req.body || {};

        const targetList = [];
        if (Array.isArray(recipients)) {
            targetList.push(...recipients);
        } else if (typeof recipients === 'string' && recipients.trim()) {
            targetList.push(...recipients.split(/[\s,;]+/));
        }
        if (to) {
            targetList.push(...String(to).split(/[\s,;]+/));
        }

        const uniquePhones = [...new Set(
            targetList.map(p => whatsappService.normalizeWhatsappPhone(String(p || '').trim())).filter(Boolean)
        )];

        if (uniquePhones.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Provide at least one valid phone number in "to" or "recipients".'
            });
        }

        if (uniquePhones.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Maximum 100 recipients per request. Please send in smaller batches.'
            });
        }

        const resolvedTemplate = String(templateName || process.env.META_WHATSAPP_MARKETING_TEMPLATE || '').trim();
        if (!resolvedTemplate) {
            return res.status(400).json({
                success: false,
                message: 'No marketing template configured yet. Pass "templateName" in the request body or set META_WHATSAPP_MARKETING_TEMPLATE in .env once Meta approves your marketing template.'
            });
        }

        const results = [];
        let sentCount = 0;
        let failedCount = 0;

        for (const phone of uniquePhones) {
            const r = await whatsappService.sendMarketingTemplateWhatsapp({
                toPhone: phone,
                templateName: resolvedTemplate,
                languageCode,
                headerText,
                headerImageUrl,
                bodyParams: Array.isArray(bodyParams) ? bodyParams : [],
                buttonParams: Array.isArray(buttonParams) ? buttonParams : [],
                buttonSubType,
                buttonIndex,
                components: Array.isArray(components) ? components : null,
                sentBy: req.user?._id || null,
                category: 'marketing'
            });
            if (r.success) sentCount++;
            else failedCount++;
            results.push({
                phone,
                success: r.success,
                provider: r.provider,
                waMessageId: r.waMessageId || null,
                error: r.error || null,
                errorCode: r.errorCode || null
            });
        }

        res.status(sentCount > 0 || failedCount === 0 ? 200 : 502).json({
            success: sentCount > 0,
            templateName: resolvedTemplate,
            total: uniquePhones.length,
            sentCount,
            failedCount,
            results
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] sendMarketingTemplate error:', err);
        res.status(500).json({ success: false, message: 'Failed to send marketing template' });
    }
};

/**
 * POST /api/whatsapp/send-template
 * Admin-only generic template sender for testing/sending utility, authentication, or marketing templates.
 */
exports.sendTemplate = async (req, res) => {
    try {
        const {
            to,
            templateName,
            languageCode = 'en',
            category = 'utility',
            headerText = null,
            headerImageUrl = null,
            bodyParams = [],
            buttonParams = [],
            buttonSubType = 'url',
            buttonIndex = '0',
            components = null
        } = req.body || {};

        const phone = whatsappService.normalizeWhatsappPhone(to);
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Valid "to" phone number is required' });
        }
        if (!templateName || !String(templateName).trim()) {
            return res.status(400).json({ success: false, message: '"templateName" is required' });
        }

        const allowedCategories = new Set(['authentication', 'utility', 'marketing', 'service']);
        const safeCategory = allowedCategories.has(category) ? category : 'utility';

        const finalComponents = Array.isArray(components) && components.length > 0
            ? components
            : whatsappService.buildTemplateComponents({
                headerText,
                headerImageUrl,
                bodyParams: Array.isArray(bodyParams) ? bodyParams : [],
                buttonParams: Array.isArray(buttonParams) ? buttonParams : [],
                buttonSubType,
                buttonIndex
            });

        const result = await whatsappService.sendTemplateMessage({
            toPhone: phone,
            templateName: String(templateName).trim(),
            languageCode: languageCode || 'en',
            components: finalComponents,
            category: safeCategory,
            logLabel: `Admin template (${templateName})`,
            logBody: `Template "${templateName}" sent by admin${bodyParams?.length ? ` • Params: ${bodyParams.join(' | ')}` : ''}`,
            sentBy: req.user?._id || null
        });

        if (!result.success) {
            return res.status(502).json({
                success: false,
                message: result.error || 'Failed to send template',
                errorCode: result.errorCode || null,
                details: result.details || null
            });
        }

        res.json({
            success: true,
            message: 'Template sent successfully',
            provider: result.provider,
            fallbackUsed: Boolean(result.fallbackUsed),
            waMessageId: result.waMessageId
        });
    } catch (err) {
        console.error('[WHATSAPP CONTROLLER] sendTemplate error:', err);
        res.status(500).json({ success: false, message: 'Failed to send template' });
    }
};
