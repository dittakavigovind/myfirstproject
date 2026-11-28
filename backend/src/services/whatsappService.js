const axios = require('axios');
const moment = require('moment');
const AstroService = require('../astrology/AstroService');
const tzUtils = require('../utils/timezoneUtils');

const ZODIAC_SIGNS = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

function sanitizeWhatsappParam(value, fallback = 'N/A', maxLen = 140) {
    if (value === undefined || value === null) return fallback;
    const cleaned = String(value)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    return (cleaned || fallback).slice(0, maxLen);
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

async function sendMsg91TemplateMessage({ toPhone, templateId, components = [], logLabel = 'WhatsApp' }) {
    const msg91AuthKey = process.env.MSG91_AUTH_KEY;
    const senderId = process.env.MSG91_SENDER_ID;

    if (!msg91AuthKey || !senderId || !templateId) {
        console.log(`[WHATSAPP SERVICE] Missing MSG91 config for ${logLabel}. Skipping.`);
        return false;
    }

    const templatePayload = {
        name: templateId,
        language: {
            code: 'en',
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
        { headers: { authkey: msg91AuthKey, 'Content-Type': 'application/json' } }
    );

    console.log(`[WHATSAPP SERVICE] ${logLabel} sent to ${toPhone}. Response:`, response.data);
    return true;
}

exports.buildProfileKundliSummaryParams = buildProfileKundliSummaryParams;

function normalizeIndianWhatsappPhone(rawPhone) {
    if (!rawPhone || typeof rawPhone !== 'string') return null;
    let phone = rawPhone.replace(/\+/g, '').replace(/\D/g, '').trim();
    if (!phone || phone.startsWith('deleted_')) return null;
    if (phone.length === 10) {
        phone = `91${phone}`;
    }
    return phone;
}

exports.sendBookingConfirmationWhatsapp = async (booking) => {
    try {
        const msg91AuthKey = process.env.MSG91_AUTH_KEY;
        const senderId = process.env.MSG91_SENDER_ID;
        // Default template name if not provided in .env
        const templateId = process.env.MSG91_BOOKING_TEMPLATE_ID || 'booking_confirmation';

        if (!msg91AuthKey || !senderId) {
            console.log('[WHATSAPP SERVICE] Missing MSG91 config. Skipping WhatsApp confirmation.');
            return false;
        }

        const phone = normalizeIndianWhatsappPhone(booking.devoteeDetails?.phoneNumber || booking.user?.phone);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No phone number found for booking:', booking.bookingId);
            return false;
        }

        const devoteeName = booking.devoteeDetails?.devotees?.[0]?.name || 'Devotee';
        const sevaName = booking.sevaDetails?.name || 'Seva';
        const templeName = booking.temple?.name || 'Temple';
        const amount = booking.sevaDetails?.price - (booking.discountAmount || 0);
        const performDate = booking.performDate ? new Date(booking.performDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Scheduled';

        // Meta Header limit is 60 chars. Total text = "Pooja/Seva Booking Confirmed - " (31 chars) + variable.
        // Truncate to 20 chars to be safe.
        const headerSevaName = sevaName.length > 20 ? sevaName.substring(0, 17) + '...' : sevaName;
        console.log(`[WHATSAPP-DEBUG] Header Var: "${headerSevaName}" (Length: ${headerSevaName.length}), Total Estimated: ${31 + headerSevaName.length}`);

        const whatsappPayload = {
            integrated_number: senderId,
            content_type: "template",
            payload: {
                messaging_product: "whatsapp",
                to: phone, // must be numeric without +
                type: "template",
                template: {
                    name: templateId,
                    language: {
                        code: "en",
                        policy: "deterministic"
                    },
                    components: [
                        {
                            type: "header",
                            parameters: [
                                { type: "text", text: headerSevaName, parameter_name: "var_1" }        // var_1 (Header)
                            ]
                        },
                        {
                            type: "body",
                            parameters: [
                                { type: "text", text: devoteeName, parameter_name: "var_2" },
                                { type: "text", text: templeName, parameter_name: "var_3" },
                                { type: "text", text: booking.bookingId, parameter_name: "var_4" },
                                { type: "text", text: sevaName, parameter_name: "var_5" },
                                { type: "text", text: `₹${amount}`, parameter_name: "var_6" },
                                { type: "text", text: performDate, parameter_name: "var_7" }
                            ]
                        }
                    ]
                }
            }
        };

        const response = await axios.post(
            'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/',
            whatsappPayload,
            { headers: { authkey: msg91AuthKey, 'Content-Type': 'application/json' } }
        );

        console.log(`[WHATSAPP SERVICE] Booking confirmation sent successfully to ${phone}. Response:`, response.data);
        return true;

    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending confirmation WhatsApp:', {
            error: error.response?.data || error.message,
            status: error.response?.status
        });
        return false;
    }
};

exports.sendProfileSetupWhatsapp = async (user, targetPath = '/') => {
    try {
        const msg91AuthKey = process.env.MSG91_AUTH_KEY;
        const senderId = process.env.MSG91_SENDER_ID;
        const templateId = process.env.MSG91_PROFILE_SETUP_TEMPLATE_ID;

        if (!msg91AuthKey || !senderId || !templateId) {
            console.log('[WHATSAPP SERVICE] Missing MSG91 profile setup config (MSG91_PROFILE_SETUP_TEMPLATE_ID). Skipping.');
            return false;
        }

        const phone = normalizeIndianWhatsappPhone(user?.phone || user?.mobileNumber);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No valid phone number found for user:', user?._id);
            return false;
        }

        const nameParamKey = process.env.MSG91_PROFILE_SETUP_NAME_PARAM ?? 'positional';
        const isSimpleSingleVarTemplate =
            templateId === 'welcome_message_after_profile_creation' ||
            templateId === 'welcome_message_after_profile_setup' ||
            process.env.MSG91_PROFILE_SETUP_MODE === 'simple';

        let bodyParameters;
        if (isSimpleSingleVarTemplate) {
            const userName = sanitizeWhatsappParam(
                user?.name && user.name !== 'User' ? user.name : 'Seeker',
                'Seeker',
                60
            );
            bodyParameters = [
                nameParamKey && nameParamKey !== 'positional'
                    ? { type: "text", text: userName, parameter_name: nameParamKey }
                    : { type: "text", text: userName }
            ];
        } else {
            const summaryValues = await buildProfileKundliSummaryParams(user);
            bodyParameters = summaryValues.map((value) => ({
                type: "text",
                text: value
            }));
        }

        const components = [
            {
                type: "body",
                parameters: bodyParameters
            }
        ];

        // Enable when the MSG91 template uses a dynamic URL button like https://way2astro.com/{{1}}
        if (process.env.MSG91_PROFILE_SETUP_BUTTON_DYNAMIC === 'true') {
            const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
            const buttonSuffix = safePath === '/' ? 'open' : `open?to=${encodeURIComponent(safePath)}`;
            components.push({
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [
                    { type: "text", text: buttonSuffix }
                ]
            });
        }

        return await sendMsg91TemplateMessage({
            toPhone: phone,
            templateId,
            components,
            logLabel: 'Profile setup WhatsApp'
        });
    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending profile setup WhatsApp:', {
            error: error.response?.data || error.message,
            status: error.response?.status
        });
        return false;
    }
};

exports.sendFirstLoginProfileReminderWhatsapp = async (user, targetPath = '/') => {
    try {
        const templateId = process.env.MSG91_FIRST_LOGIN_REMINDER_TEMPLATE_ID;
        if (!templateId) {
            console.log('[WHATSAPP SERVICE] Missing MSG91_FIRST_LOGIN_REMINDER_TEMPLATE_ID. Skipping reminder.');
            return false;
        }

        const phone = normalizeIndianWhatsappPhone(user?.phone || user?.mobileNumber);
        if (!phone) {
            console.log('[WHATSAPP SERVICE] No valid phone number found for first-login reminder:', user?._id);
            return false;
        }

        const components = [];
        if (process.env.MSG91_FIRST_LOGIN_BUTTON_DYNAMIC === 'true') {
            const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
            const buttonSuffix = safePath === '/' ? 'open' : `open?to=${encodeURIComponent(safePath)}`;
            components.push({
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [
                    { type: "text", text: buttonSuffix }
                ]
            });
        }

        return await sendMsg91TemplateMessage({
            toPhone: phone,
            templateId,
            components,
            logLabel: 'First-login profile reminder WhatsApp'
        });
    } catch (error) {
        console.error('[WHATSAPP SERVICE] Error sending first-login profile reminder WhatsApp:', {
            error: error.response?.data || error.message,
            status: error.response?.status
        });
        return false;
    }
};
