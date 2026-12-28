const axios = require('axios');
const moment = require('moment');
const AstroService = require('../astrology/AstroService');
const tzUtils = require('../utils/timezoneUtils');
const WhatsappMessage = require('../models/WhatsappMessage');
const User = require('../models/User');

const ZODIAC_SIGNS = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const SIMPLE_SINGLE_VAR_TEMPLATES = new Set([
    'welcome_message_after_prof',
    'welcome_message_after_profile_creation',
    'welcome_message_after_profile_setup'
]);

function getMetaConfig() {
    return {
        accessToken: process.env.META_WHATSAPP_ACCESS_TOKEN || '',
        phoneNumberId: process.env.META_WHATSAPP_PHONE_NUMBER_ID || '',
        wabaId: process.env.META_WHATSAPP_WABA_ID || '',
        apiVersion: process.env.META_WHATSAPP_API_VERSION || 'v25.0',
        verifyToken: process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN || '',
        appSecret: process.env.META_APP_SECRET || ''
    };
}

function getMsg91Config() {
    return {
        authKey: process.env.MSG91_AUTH_KEY || '',
        senderId: process.env.MSG91_SENDER_ID || ''
    };
}

function isMetaConfigured() {
    const { accessToken, phoneNumberId } = getMetaConfig();
    return Boolean(accessToken && phoneNumberId);
}

function isMsg91Configured() {
    const { authKey, senderId } = getMsg91Config();
    return Boolean(authKey && senderId);
}

function getPreferredProvider() {
    const configured = String(process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
    if (configured === 'meta') return 'meta';
    if (configured === 'msg91') return 'msg91';
    if (isMetaConfigured()) return 'meta';
    if (isMsg91Configured()) return 'msg91';
    return 'meta';
}

function shouldFallbackToMsg91() {
    if (process.env.WHATSAPP_FALLBACK_TO_MSG91 === 'false') return false;
    return isMsg91Configured();
}

function getDefaultTemplates() {
    return {
        otp: {
            meta: process.env.META_WHATSAPP_OTP_TEMPLATE || 'otp',
            msg91: process.env.MSG91_WHATSAPP_TEMPLATE_ID || 'otp',
            language: process.env.META_WHATSAPP_OTP_LANGUAGE || 'en'
        },
        booking: {
            meta: process.env.META_WHATSAPP_BOOKING_TEMPLATE || 'booking_confirmation',
            msg91: process.env.MSG91_BOOKING_TEMPLATE_ID || 'booking_confirmation',
            language: process.env.META_WHATSAPP_BOOKING_LANGUAGE || 'en'
        },
        profileSetup: {
            meta: process.env.META_WHATSAPP_PROFILE_SETUP_TEMPLATE || 'birth_profile_kundli_summary',
            msg91: process.env.MSG91_PROFILE_SETUP_TEMPLATE_ID || 'birth_profile_kundli_summary',
            language: process.env.META_WHATSAPP_PROFILE_SETUP_LANGUAGE || 'en'
        },
        simpleWelcome: {
            meta: process.env.META_WHATSAPP_SIMPLE_WELCOME_TEMPLATE || 'welcome_message_after_profile_creation',
            msg91: process.env.MSG91_SIMPLE_WELCOME_TEMPLATE_ID || 'welcome_message_after_profile_creation',
            language: process.env.META_WHATSAPP_SIMPLE_WELCOME_LANGUAGE || 'en'
        },
        firstLoginReminder: {
            meta: process.env.META_WHATSAPP_FIRST_LOGIN_REMINDER_TEMPLATE || 'welcome_message_after_first_login',
            msg91: process.env.MSG91_FIRST_LOGIN_REMINDER_TEMPLATE_ID || '',
            language: process.env.META_WHATSAPP_FIRST_LOGIN_REMINDER_LANGUAGE || 'en'
        },
        marketing: {
            meta: process.env.META_WHATSAPP_MARKETING_TEMPLATE || '',
            msg91: process.env.MSG91_MARKETING_TEMPLATE_ID || '',
            language: process.env.META_WHATSAPP_MARKETING_LANGUAGE || 'en'
        }
    };
}

function hasFirstLoginReminderTemplate() {
    const templates = getDefaultTemplates();
    if (getPreferredProvider() === 'meta' && isMetaConfigured()) {
        return Boolean(templates.firstLoginReminder.meta);
    }
    if (isMsg91Configured()) {
        return Boolean(templates.firstLoginReminder.msg91);
    }
    return false;
}

function sanitizeWhatsappParam(value, fallback = 'N/A', maxLen = 140) {
    if (value === undefined || value === null) return fallback;
    const cleaned = String(value)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    return (cleaned || fallback).slice(0, maxLen);
}

function normalizeWhatsappPhone(rawPhone) {
    if (!rawPhone || typeof rawPhone !== 'string') return null;
    let phone = rawPhone.replace(/\+/g, '').replace(/\D/g, '').trim();
    if (!phone || phone.startsWith('deleted_')) return null;
    if (phone.length === 10) {
        phone = `91${phone}`;
    }
    return phone;
}

function formatBirthTimeDisplay(timeStr) {
    if (!timeStr) return 'N/A';
    const parsed = moment(timeStr, ['HH:mm', 'HH:mm:ss', 'h:mm A', 'hh:mm A'], true);
    return parsed.isValid() ? parsed.format('hh:mm A') : String(timeStr);
}

function formatDashaDate(dateStr) {
    if (!dateStr) return '';
    const parsed = moment(dateStr, ['YYYY-MM-DD', moment.ISO_8601], true);
    return parsed.isValid() ? parsed.format('DD MMM YYYY') : String(dateStr);
}

function formatBirthDate(rawDate, rawTimezone, format) {
    if (!rawDate) return null;
    if (tzUtils.isValidTimezone(rawTimezone)) {
        return tzUtils.formatInTimezone(rawDate, rawTimezone, format);
    }
    const numericOffset = Number(rawTimezone);
    if (!Number.isNaN(numericOffset) && rawTimezone !== '' && rawTimezone !== null && rawTimezone !== undefined) {
        return moment(rawDate).utcOffset(numericOffset * 60).format(format);
    }
    return tzUtils.formatInTimezone(rawDate, 'Asia/Kolkata', format);
}

async function findUserIdByPhone(normalizedPhone) {
    if (!normalizedPhone) return null;
    try {
        const last10 = normalizedPhone.length > 10 ? normalizedPhone.slice(-10) : normalizedPhone;
        const candidates = [normalizedPhone, `+${normalizedPhone}`, last10, `+91${last10}`, `91${last10}`];
        const user = await User.findOne({
            $or: [
                { phone: { $in: candidates } },
                { mobileNumber: { $in: candidates } }
            ]
        }).select('_id').lean();
        return user?._id || null;
    } catch {
        return null;
    }
}

async function logOutboundMessage({
    waMessageId = null,
    phone,
    userId = null,
    category = 'utility',
    type = 'template',
    provider = 'meta',
    templateName = null,
    body = '',
    replyToWaMessageId = null,
    status = 'sent',
    errorCode = null,
    errorMessage = null,
    sentBy = null,
    metadata = null
}) {
    try {
        const resolvedUserId = userId || await findUserIdByPhone(phone);
        const doc = {
            phone,
            user: resolvedUserId,
            direction: 'outbound',
            category,
            type,
            provider,
            templateName,
            body,
            replyToWaMessageId,
            status,
            errorCode,
            errorMessage,
            isReadByAdmin: true,
            sentBy,
            metadata,
            timestamp: new Date()
        };
        if (waMessageId) {
            doc.waMessageId = waMessageId;
        }
        await WhatsappMessage.create(doc);
    } catch (err) {
        // Non-blocking: logging should never break actual message delivery
        console.warn('[WHATSAPP LOG] Failed to persist outbound message:', err.message);
    }
}

async function buildProfileKundliSummaryParams(user) {
    const birth = user?.birthDetails || {};
    const rawDate = birth.date || birth.dob;
    const rawTime = birth.time || birth.tob || '';
    const rawPlace = birth.place || birth.pob || 'Not specified';

    const userName = sanitizeWhatsappParam(
        user?.name && user.name !== 'User' ? user.name : 'Seeker',
        'Seeker',
        60
    );

    const dateISO = formatBirthDate(rawDate, birth.timezone, 'YYYY-MM-DD');
    const dobDisplay = rawDate
        ? sanitizeWhatsappParam(formatBirthDate(rawDate, birth.timezone, 'DD MMM YYYY') || dateISO, 'N/A', 40)
        : 'N/A';
    const tobDisplay = sanitizeWhatsappParam(formatBirthTimeDisplay(rawTime), 'N/A', 40);
    const pobDisplay = sanitizeWhatsappParam(rawPlace, 'Not specified', 100);

    let kundli = null;
    const calcLat = birth.lat ?? birth.latitude;
    const calcLng = birth.lng ?? birth.longitude;
    const calcTz = birth.timezone || 5.5;

    if (dateISO && rawTime && calcLat !== undefined && calcLng !== undefined) {
        try {
            kundli = await AstroService.generateKundli(dateISO, rawTime, calcLat, calcLng, calcTz, 'en');
        } catch (err) {
            console.warn('[WHATSAPP SERVICE] Kundli calc fallback to saved birthDetails:', err.message);
        }
    }

    const tithi = kundli?.panchang?.tithi || birth.tithi || 'N/A';
    const vara = kundli?.panchang?.vara || birth.vara || 'N/A';
    const tithiVaara = sanitizeWhatsappParam(`${tithi} • ${vara}`);

    const nakshatraText =
        kundli?.panchang?.nakshatra ||
        (birth.nakshatra
            ? (birth.pada ? `${birth.nakshatra} (Pada ${birth.pada})` : birth.nakshatra)
            : 'N/A');
    const nakshatraPada = sanitizeWhatsappParam(nakshatraText);

    const ascSignName =
        kundli?.houses?.ascendant !== undefined
            ? ZODIAC_SIGNS[Math.floor((kundli.houses.ascendant / 30) % 12)]
            : (birth.ascendant || 'N/A');
    const lagnaDisplay = sanitizeWhatsappParam(ascSignName);

    const sunPlanet = kundli?.planets?.Sun;
    const sunSignText = sunPlanet?.sign
        ? `${ZODIAC_SIGNS[sunPlanet.sign - 1]}${sunPlanet.pada ? ` (Pada ${sunPlanet.pada})` : ''}`
        : 'N/A';
    const moonPlanet = kundli?.planets?.Moon;
    const moonSignText = moonPlanet?.sign
        ? ZODIAC_SIGNS[moonPlanet.sign - 1]
        : (birth.moonSign || 'N/A');
    const sunMoonDisplay = sanitizeWhatsappParam(`Sun: ${sunSignText} • Moon: ${moonSignText}`);

    const yoga = kundli?.panchang?.yoga || birth.yoga || 'N/A';
    const karana = kundli?.panchang?.karana || birth.karana || 'N/A';
    const yogaKaranaDisplay = sanitizeWhatsappParam(`${yoga} • ${karana}`);

    const currentPath = kundli?.dashas?.currentPath || [];
    const mahadasha = currentPath[0];
    const antardasha = currentPath[1];
    let dashaDisplay = 'N/A';
    if (mahadasha?.lord) {
        const mdEnd = formatDashaDate(mahadasha.end);
        const mdText = mdEnd ? `${mahadasha.lord} Mahadasha (till ${mdEnd})` : `${mahadasha.lord} Mahadasha`;
        if (antardasha?.lord) {
            const adEnd = formatDashaDate(antardasha.end);
            const adText = adEnd ? `${antardasha.lord} Antardasha (till ${adEnd})` : `${antardasha.lord} Antardasha`;
            dashaDisplay = sanitizeWhatsappParam(`${mdText} • ${adText}`, 'N/A', 160);
        } else {
            dashaDisplay = sanitizeWhatsappParam(mdText, 'N/A', 160);
        }
    }

    return [
        userName,
        dobDisplay,
        tobDisplay,
        pobDisplay,
        tithiVaara,
        nakshatraPada,
        lagnaDisplay,
        sunMoonDisplay,
        yogaKaranaDisplay,
        dashaDisplay,
    ];
}

function buildTemplateComponents({
    headerText = null,
    headerImageUrl = null,
    bodyParams = [],
    buttonParams = [],
    buttonSubType = 'url',
    buttonIndex = '0'
} = {}) {
    const components = [];

    if (headerImageUrl) {
        components.push({
            type: 'header',
            parameters: [{ type: 'image', image: { link: String(headerImageUrl).trim() } }]
        });
    } else if (headerText !== null && headerText !== undefined && String(headerText).trim() !== '') {
        components.push({
            type: 'header',
            parameters: [{ type: 'text', text: sanitizeWhatsappParam(headerText, '', 60) }]
        });
    }

    if (Array.isArray(bodyParams) && bodyParams.length > 0) {
        components.push({
            type: 'body',
            parameters: bodyParams.map((p) => {
                if (p && typeof p === 'object' && p.type) return p;
                return { type: 'text', text: sanitizeWhatsappParam(p, 'N/A', 1024) };
            })
        });
    }

    if (Array.isArray(buttonParams) && buttonParams.length > 0) {
        components.push({
            type: 'button',
            sub_type: buttonSubType,
            index: String(buttonIndex),
            parameters: buttonParams.map((p) => {
                if (p && typeof p === 'object' && p.type) return p;
                return { type: 'text', text: String(p) };
            })
        });
    }

    return components;
}

async function sendViaMetaCloudApi({ payload }) {
    const { accessToken, phoneNumberId, apiVersion } = getMetaConfig();
    if (!accessToken || !phoneNumberId) {
        throw new Error('Meta WhatsApp Cloud API credentials (META_WHATSAPP_ACCESS_TOKEN, META_WHATSAPP_PHONE_NUMBER_ID) are missing.');
    }

    const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
    const response = await axios.post(url, payload, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        },
        timeout: 15000
    });

    const waMessageId = response.data?.messages?.[0]?.id || null;
    return { waMessageId, data: response.data };
}

async function sendViaMsg91({ toPhone, templateName, languageCode = 'en', components = [] }) {
    const { authKey, senderId } = getMsg91Config();
    if (!authKey || !senderId) {
        throw new Error('MSG91 credentials (MSG91_AUTH_KEY, MSG91_SENDER_ID) are missing.');
    }

    const templatePayload = {
        name: templateName,
        language: {
            code: languageCode,
            policy: 'deterministic'
        }
    };

    if (Array.isArray(components) && components.length > 0) {
        templatePayload.components = components;
    }

    const whatsappPayload = {
        integrated_number: senderId,
        content_type: 'template',
        payload: {
            messaging_product: 'whatsapp',
            to: toPhone,
            type: 'template',
            template: templatePayload
        }
    };

    const response = await axios.post(
        'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/',
        whatsappPayload,
        {
            headers: { authkey: authKey, 'Content-Type': 'application/json' },
            timeout: 15000
        }
    );

    const waMessageId = response.data?.request_id || response.data?.data?.id || null;
    return { waMessageId, data: response.data };
}

async function sendTemplateMessage({
    toPhone,
    templateName,
    msg91TemplateName = null,
    languageCode = 'en',
    components = [],
    category = 'utility',
    logLabel = 'WhatsApp',
    logBody = null,
    userId = null,
    sentBy = null,
    metadata = null,
    allowFallback = true,
    skipLog = false
}) {
    const normalizedPhone = normalizeWhatsappPhone(toPhone);
    if (!normalizedPhone) {
        return { success: false, error: 'Invalid phone number', provider: null, waMessageId: null };
    }

    const preferred = getPreferredProvider();
    const resolvedMetaTemplate = templateName;
    const resolvedMsg91Template = msg91TemplateName || templateName;
    const summaryText = logBody || `Template: ${resolvedMetaTemplate || resolvedMsg91Template}`;

    const tryMeta = async () => {
        if (!resolvedMetaTemplate) {
            throw new Error(`Missing Meta template name for ${logLabel}.`);
        }
        const metaTemplate = {
            name: resolvedMetaTemplate,
            language: { code: languageCode }
        };
        if (Array.isArray(components) && components.length > 0) {
            metaTemplate.components = components;
        }
        const payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normalizedPhone,
            type: 'template',
            template: metaTemplate
        };
        return sendViaMetaCloudApi({ payload });
    };

    const tryMsg91 = async () => {
        if (!resolvedMsg91Template) {
            throw new Error(`Missing MSG91 template name for ${logLabel}.`);
        }
        return sendViaMsg91({
            toPhone: normalizedPhone,
            templateName: resolvedMsg91Template,
            languageCode,
            components
        });
    };

    // Ordered attempts: preferred first, then optional MSG91 fallback
    const attempts = [];
    if (preferred === 'meta') {
        if (isMetaConfigured()) {
            attempts.push({ provider: 'meta', run: tryMeta, usedTemplate: resolvedMetaTemplate });
        }
        if (allowFallback && shouldFallbackToMsg91() && resolvedMsg91Template) {
            attempts.push({ provider: 'msg91', run: tryMsg91, usedTemplate: resolvedMsg91Template });
        }
    } else {
        if (isMsg91Configured()) {
            attempts.push({ provider: 'msg91', run: tryMsg91, usedTemplate: resolvedMsg91Template });
        }
        if (allowFallback && isMetaConfigured() && resolvedMetaTemplate) {
            attempts.push({ provider: 'meta', run: tryMeta, usedTemplate: resolvedMetaTemplate });
        }
    }

    if (attempts.length === 0) {
        const msg = `No WhatsApp provider configured for ${logLabel}. Configure Meta Cloud API (META_WHATSAPP_ACCESS_TOKEN & META_WHATSAPP_PHONE_NUMBER_ID) or MSG91 fallback.`;
        console.log(`[WHATSAPP SERVICE] ${msg}`);
        return { success: false, error: msg, provider: preferred, waMessageId: null };
    }

    let lastError = null;
    for (let i = 0; i < attempts.length; i++) {
        const attempt = attempts[i];
        try {
            const result = await attempt.run();
            console.log(`[WHATSAPP SERVICE] ${logLabel} sent via ${attempt.provider.toUpperCase()} to ${normalizedPhone}.`, result.waMessageId || result.data);
            if (!skipLog) {
                await logOutboundMessage({
                    waMessageId: result.waMessageId,
                    phone: normalizedPhone,
                    userId,
                    category,
                    type: 'template',
                    provider: attempt.provider,
                    templateName: attempt.usedTemplate,
                    body: summaryText,
                    status: 'sent',
                    sentBy,
                    metadata: { ...(metadata || {}), fallbackUsed: i > 0 }
                });
            }
            return {
                success: true,
                provider: attempt.provider,
                fallbackUsed: i > 0,
                waMessageId: result.waMessageId,
                data: result.data
            };
        } catch (err) {
            const errMeta = err.response?.data?.error;
            const errMsg = errMeta?.message || err.response?.data?.message || err.message;
            const errCode = errMeta?.code ? String(errMeta.code) : (err.response?.status ? String(err.response.status) : null);
            lastError = { message: errMsg, code: errCode, raw: err.response?.data || err.message, provider: attempt.provider, template: attempt.usedTemplate };
            console.error(`[WHATSAPP SERVICE] ${logLabel} failed via ${attempt.provider.toUpperCase()}:`, {
                code: errCode,
                error: lastError.raw
            });
            if (i < attempts.length - 1) {
                console.warn(`[WHATSAPP SERVICE] Falling back to ${attempts[i + 1].provider.toUpperCase()} for ${logLabel}...`);
            }
        }
    }

    if (!skipLog) {
        await logOutboundMessage({
            phone: normalizedPhone,
            userId,
            category,
            type: 'template',
            provider: lastError?.provider || preferred,
            templateName: lastError?.template || resolvedMetaTemplate,
            body: summaryText,
            status: 'failed',
            errorCode: lastError?.code || null,
            errorMessage: lastError?.message || 'Send failed',
            sentBy,
            metadata
        });
    }

    return {
        success: false,
        provider: lastError?.provider || preferred,
        waMessageId: null,
        error: lastError?.message || 'Failed to send WhatsApp message',
        errorCode: lastError?.code || null,
        details: lastError?.raw || null
    };
}

/**
 * Send a free-form WhatsApp reply (Meta Cloud API only; requires active 24-hour customer service window).
 */
async function sendTextMessage({
    toPhone,
    text,
    replyToWaMessageId = null,
    sentBy = null,
    category = 'service',
    userId = null
}) {
    const normalizedPhone = normalizeWhatsappPhone(toPhone);
    if (!normalizedPhone) {
        return { success: false, error: 'Invalid phone number' };
    }
    const cleanText = String(text || '').trim();
    if (!cleanText) {
        return { success: false, error: 'Reply message text cannot be empty' };
    }
    if (!isMetaConfigured()) {
        return {
            success: false,
            error: 'Meta WhatsApp Cloud API is not configured. Set META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_PHONE_NUMBER_ID to send replies.'
        };
    }

    const payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone,
        type: 'text',
        text: {
            preview_url: true,
            body: cleanText.slice(0, 4096)
        }
    };

    if (replyToWaMessageId) {
        payload.context = { message_id: replyToWaMessageId };
    }

    try {
        const result = await sendViaMetaCloudApi({ payload });
        await logOutboundMessage({
            waMessageId: result.waMessageId,
            phone: normalizedPhone,
            userId,
            category,
            type: 'text',
            provider: 'meta',
            body: cleanText.slice(0, 4096),
            replyToWaMessageId: replyToWaMessageId || null,
            status: 'sent',
            sentBy
        });
        return {
            success: true,
            provider: 'meta',
            waMessageId: result.waMessageId,
            data: result.data
        };
    } catch (err) {
        const errMeta = err.response?.data?.error;
        const errMsg = errMeta?.message || err.message;
        const errCode = errMeta?.code ? String(errMeta.code) : (err.response?.status ? String(err.response.status) : null);
        console.error('[WHATSAPP SERVICE] Free-form reply failed:', { code: errCode, error: err.response?.data || err.message });
        await logOutboundMessage({
            phone: normalizedPhone,
            userId,
            category,
            type: 'text',
            provider: 'meta',
            body: cleanText.slice(0, 4096),
            replyToWaMessageId: replyToWaMessageId || null,
            status: 'failed',
            errorCode: errCode,
            errorMessage: errMsg,
            sentBy
        });
        return {
            success: false,
            provider: 'meta',
            error: errMsg,
            errorCode: errCode,
            details: err.response?.data || null
        };
    }
}

/**
 * Authentication OTP template (Meta: `otp`, en)
 */
exports.sendOtpWhatsapp = async (rawPhone, otp) => {
    const templates = getDefaultTemplates().otp;
    const includeButton = process.env.WHATSAPP_OTP_BUTTON_ENABLED !== 'false';

    const components = [
        {
            type: 'body',
            parameters: [{ type: 'text', text: String(otp) }]
        }
    ];

    if (includeButton) {
        components.push({
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: String(otp) }]
        });
    }

    return sendTemplateMessage({
        toPhone: rawPhone,
        templateName: templates.meta,
        msg91TemplateName: templates.msg91,
        languageCode: templates.language,
        components,
        category: 'authentication',
        logLabel: 'OTP WhatsApp',
        // Never persist plaintext OTP codes in DB
        logBody: 'OTP verification code sent'
    });
};

/**
 * Utility: Pooja/Seva Booking Confirmation (Meta: `booking_confirmation`, en)
 */
exports.sendBookingConfirmationWhatsapp = async (booking) => {
    try {
        const templates = getDefaultTemplates().booking;
        const phone = normalizeWhatsappPhone(booking.devoteeDetails?.phoneNumber || booking.user?.phone);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No phone number found for booking:', booking.bookingId);
            return false;
        }

        const devoteeName = sanitizeWhatsappParam(booking.devoteeDetails?.devotees?.[0]?.name || 'Devotee', 'Devotee', 80);
        const sevaName = sanitizeWhatsappParam(booking.sevaDetails?.name || 'Seva', 'Seva', 100);
        const templeName = sanitizeWhatsappParam(booking.temple?.name || 'Temple', 'Temple', 100);
        const amount = booking.sevaDetails?.price - (booking.discountAmount || 0);
        const performDate = booking.performDate
            ? new Date(booking.performDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
            : 'Scheduled';

        // Meta header limit is 60 chars. "Pooja/Seva Booking Confirmed - " (31 chars) + var <= 60.
        const headerSevaName = sevaName.length > 20 ? sevaName.substring(0, 17) + '...' : sevaName;
        const usePositional = String(process.env.WHATSAPP_BOOKING_PARAM_STYLE || 'named').toLowerCase() === 'positional';

        const mkParam = (text, name) => (usePositional ? { type: 'text', text } : { type: 'text', text, parameter_name: name });

        const components = [
            {
                type: 'header',
                parameters: [mkParam(headerSevaName, 'var_1')]
            },
            {
                type: 'body',
                parameters: [
                    mkParam(devoteeName, 'var_2'),
                    mkParam(templeName, 'var_3'),
                    mkParam(String(booking.bookingId || 'N/A'), 'var_4'),
                    mkParam(sevaName, 'var_5'),
                    mkParam(`₹${amount}`, 'var_6'),
                    mkParam(performDate, 'var_7')
                ]
            }
        ];

        const result = await sendTemplateMessage({
            toPhone: phone,
            templateName: templates.meta,
            msg91TemplateName: templates.msg91,
            languageCode: templates.language,
            components,
            category: 'utility',
            logLabel: 'Booking confirmation WhatsApp',
            logBody: `Booking confirmed: ${booking.bookingId} • ${sevaName} at ${templeName} (₹${amount}, ${performDate})`,
            userId: booking.user?._id || booking.user || null,
            metadata: { bookingId: booking.bookingId }
        });

        return Boolean(result.success);
    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending confirmation WhatsApp:', error.message);
        return false;
    }
};

/**
 * Utility: Profile Setup Welcome / Kundli Summary
 * Meta: `birth_profile_kundli_summary` (10 vars) OR `welcome_message_after_prof` (1 var)
 */
exports.sendProfileSetupWhatsapp = async (user, targetPath = '/') => {
    try {
        const templates = getDefaultTemplates().profileSetup;
        const phone = normalizeWhatsappPhone(user?.phone || user?.mobileNumber);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No valid phone number found for user:', user?._id);
            return false;
        }

        const activeTemplate = (getPreferredProvider() === 'meta' && isMetaConfigured())
            ? templates.meta
            : (templates.msg91 || templates.meta);

        const nameParamKey = process.env.WHATSAPP_PROFILE_SETUP_NAME_PARAM || process.env.MSG91_PROFILE_SETUP_NAME_PARAM || 'positional';
        const isSimpleSingleVarTemplate =
            SIMPLE_SINGLE_VAR_TEMPLATES.has(activeTemplate) ||
            process.env.WHATSAPP_PROFILE_SETUP_MODE === 'simple' ||
            process.env.MSG91_PROFILE_SETUP_MODE === 'simple';

        let bodyParameters;
        let logBody;
        if (isSimpleSingleVarTemplate) {
            const userName = sanitizeWhatsappParam(
                user?.name && user.name !== 'User' ? user.name : 'Seeker',
                'Seeker',
                60
            );
            bodyParameters = [
                nameParamKey && nameParamKey !== 'positional'
                    ? { type: 'text', text: userName, parameter_name: nameParamKey }
                    : { type: 'text', text: userName }
            ];
            logBody = `Profile setup welcome sent to ${userName}`;
        } else {
            const summaryValues = await buildProfileKundliSummaryParams(user);
            bodyParameters = summaryValues.map((value) => ({ type: 'text', text: value }));
            logBody = `Birth profile Kundli summary sent to ${summaryValues[0]} (Lagna: ${summaryValues[6]}, ${summaryValues[7]})`;
        }

        const components = [{ type: 'body', parameters: bodyParameters }];
        const isDynamicBtn =
            process.env.WHATSAPP_PROFILE_SETUP_BUTTON_DYNAMIC === 'true' ||
            process.env.MSG91_PROFILE_SETUP_BUTTON_DYNAMIC === 'true';

        if (isDynamicBtn) {
            const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
            const buttonSuffix = safePath === '/' ? 'open' : `open?to=${encodeURIComponent(safePath)}`;
            components.push({
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: buttonSuffix }]
            });
        }

        const result = await sendTemplateMessage({
            toPhone: phone,
            templateName: templates.meta,
            msg91TemplateName: templates.msg91,
            languageCode: templates.language,
            components,
            category: 'utility',
            logLabel: 'Profile setup WhatsApp',
            logBody,
            userId: user?._id || null
        });

        return Boolean(result.success);
    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending profile setup WhatsApp:', error.message);
        return false;
    }
};

/**
 * Utility: Simple Welcome Message (Meta: `welcome_message_after_profile_creation`, en)
 */
exports.sendSimpleWelcomeWhatsapp = async (user, targetPath = '/') => {
    const templates = getDefaultTemplates().simpleWelcome;
    const phone = normalizeWhatsappPhone(user?.phone || user?.mobileNumber);
    if (!phone) return { success: false, error: 'No valid phone number found' };

    const userName = sanitizeWhatsappParam(user?.name && user.name !== 'User' ? user.name : 'Seeker', 'Seeker', 60);
    const components = [{ type: 'body', parameters: [{ type: 'text', text: userName }] }];

    if (process.env.WHATSAPP_SIMPLE_WELCOME_BUTTON_DYNAMIC === 'true') {
        const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
        const buttonSuffix = safePath === '/' ? 'open' : `open?to=${encodeURIComponent(safePath)}`;
        components.push({
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: buttonSuffix }]
        });
    }

    return sendTemplateMessage({
        toPhone: phone,
        templateName: templates.meta,
        msg91TemplateName: templates.msg91,
        languageCode: templates.language,
        components,
        category: 'utility',
        logLabel: 'Simple welcome WhatsApp',
        logBody: `Welcome message sent to ${userName}`,
        userId: user?._id || null
    });
};

/**
 * Utility: First-Login Incomplete Profile Reminder (Meta: `welcome_message_after_first_login`, en)
 */
exports.sendFirstLoginProfileReminderWhatsapp = async (user, targetPath = '/') => {
    try {
        const templates = getDefaultTemplates().firstLoginReminder;
        if (!templates.meta && !templates.msg91) {
            console.log('[WHATSAPP SERVICE] Missing first-login reminder template name. Skipping.');
            return false;
        }

        const phone = normalizeWhatsappPhone(user?.phone || user?.mobileNumber);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No valid phone number found for first-login reminder:', user?._id);
            return false;
        }

        const components = [];
        const isDynamicBtn =
            process.env.WHATSAPP_FIRST_LOGIN_BUTTON_DYNAMIC === 'true' ||
            process.env.MSG91_FIRST_LOGIN_BUTTON_DYNAMIC === 'true';

        if (isDynamicBtn) {
            const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
            const buttonSuffix = safePath === '/' ? 'open' : `open?to=${encodeURIComponent(safePath)}`;
            components.push({
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: buttonSuffix }]
            });
        }

        const result = await sendTemplateMessage({
            toPhone: phone,
            templateName: templates.meta,
            msg91TemplateName: templates.msg91,
            languageCode: templates.language,
            components,
            category: 'utility',
            logLabel: 'First-login profile reminder WhatsApp',
            logBody: 'Incomplete profile setup reminder sent',
            userId: user?._id || null
        });

        return Boolean(result.success);
    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending first-login profile reminder WhatsApp:', error.message);
        return false;
    }
};

/**
 * Marketing: Reusable Marketing Template Sender
 */
exports.sendMarketingTemplateWhatsapp = async ({
    toPhone,
    templateName,
    languageCode = 'en',
    components = null,
    headerText = null,
    headerImageUrl = null,
    bodyParams = [],
    buttonParams = [],
    buttonSubType = 'url',
    buttonIndex = '0',
    sentBy = null,
    category = 'marketing'
}) => {
    const resolvedTemplate = String(templateName || getDefaultTemplates().marketing.meta || '').trim();
    if (!resolvedTemplate) {
        return {
            success: false,
            error: 'No marketing template specified. Pass templateName or set META_WHATSAPP_MARKETING_TEMPLATE in .env.'
        };
    }

    const finalComponents = Array.isArray(components) && components.length > 0
        ? components
        : buildTemplateComponents({ headerText, headerImageUrl, bodyParams, buttonParams, buttonSubType, buttonIndex });

    const bodyPreview = bodyParams?.length
        ? `Marketing template "${resolvedTemplate}" • Params: ${bodyParams.join(' | ')}`
        : `Marketing template "${resolvedTemplate}"`;

    return sendTemplateMessage({
        toPhone,
        templateName: resolvedTemplate,
        msg91TemplateName: resolvedTemplate,
        languageCode: languageCode || 'en',
        components: finalComponents,
        category,
        logLabel: `${category === 'marketing' ? 'Marketing' : 'Template'} WhatsApp (${resolvedTemplate})`,
        logBody: bodyPreview,
        sentBy
    });
};

/**
 * Fetch approved/pending message templates directly from Meta Graph API.
 */
exports.fetchMetaTemplates = async () => {
    const { accessToken, wabaId, apiVersion } = getMetaConfig();
    if (!accessToken || !wabaId) {
        return {
            success: false,
            error: 'META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_WABA_ID are required to list templates from Meta.'
        };
    }

    try {
        const url = `https://graph.facebook.com/${apiVersion}/${wabaId}/message_templates?limit=100`;
        const response = await axios.get(url, {
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: 15000
        });
        return { success: true, templates: response.data?.data || [] };
    } catch (err) {
        const errMeta = err.response?.data?.error;
        return {
            success: false,
            error: errMeta?.message || err.message,
            code: errMeta?.code ? String(errMeta.code) : null
        };
    }
};

exports.getProviderStatus = () => {
    const meta = getMetaConfig();
    return {
        preferredProvider: getPreferredProvider(),
        metaConfigured: isMetaConfigured(),
        metaWabaConfigured: Boolean(meta.wabaId),
        metaWebhookVerifyConfigured: Boolean(meta.verifyToken),
        metaSignatureVerifyConfigured: Boolean(meta.appSecret),
        metaApiVersion: meta.apiVersion,
        msg91Configured: isMsg91Configured(),
        fallbackToMsg91: shouldFallbackToMsg91(),
        templates: getDefaultTemplates(),
        bookingParamStyle: String(process.env.WHATSAPP_BOOKING_PARAM_STYLE || 'named').toLowerCase()
    };
};

exports.buildProfileKundliSummaryParams = buildProfileKundliSummaryParams;
exports.buildTemplateComponents = buildTemplateComponents;
exports.normalizeWhatsappPhone = normalizeWhatsappPhone;
exports.hasFirstLoginReminderTemplate = hasFirstLoginReminderTemplate;
exports.findUserIdByPhone = findUserIdByPhone;
exports.sendTemplateMessage = sendTemplateMessage;
exports.sendTextMessage = sendTextMessage;
exports.getMetaConfig = getMetaConfig;
