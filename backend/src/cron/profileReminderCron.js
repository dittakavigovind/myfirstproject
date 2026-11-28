const cron = require('node-cron');
const User = require('../models/User');
const whatsappService = require('../services/whatsappService');

let isRunning = false;

/**
 * Checks every minute for new seekers whose firstLoginAt was 2-15 minutes ago
 * and who still haven't completed their birth details, sending a one-time
 * WhatsApp reminder via welcome_message_after_first_login.
 */
exports.initProfileReminderCron = () => {
    cron.schedule('* * * * *', async () => {
        if (isRunning) return;
        if (!process.env.MSG91_FIRST_LOGIN_REMINDER_TEMPLATE_ID) return;

        isRunning = true;
        try {
            const now = Date.now();
            const twoMinutesAgo = new Date(now - 2 * 60 * 1000);
            const fifteenMinutesAgo = new Date(now - 15 * 60 * 1000);

            const candidates = await User.find({
                role: 'user',
                isDeleted: { $ne: true },
                isBlocked: { $ne: true },
                profileReminderWhatsappSent: { $ne: true },
                profileWelcomeWhatsappSent: { $ne: true },
                firstLoginAt: { $gte: fifteenMinutesAgo, $lte: twoMinutesAgo },
                $and: [
                    {
                        $or: [
                            { phone: { $exists: true, $nin: ['', null] } },
                            { mobileNumber: { $exists: true, $nin: ['', null] } }
                        ]
                    },
                    {
                        $or: [
                            { name: { $exists: false } },
                            { name: null },
                            { name: '' },
                            { name: 'User' },
                            { gender: { $exists: false } },
                            { gender: null },
                            { gender: '' },
                            { 'birthDetails.date': { $exists: false } },
                            { 'birthDetails.date': null },
                            { 'birthDetails.time': { $exists: false } },
                            { 'birthDetails.time': null },
                            { 'birthDetails.time': '' }
                        ]
                    }
                ]
            }).select('_id phone mobileNumber');

            for (const candidate of candidates) {
                const claimed = await User.findOneAndUpdate(
                    {
                        _id: candidate._id,
                        profileReminderWhatsappSent: { $ne: true },
                        profileWelcomeWhatsappSent: { $ne: true }
                    },
                    { $set: { profileReminderWhatsappSent: true } },
                    { new: true }
                );

                if (!claimed) continue;

                const sent = await whatsappService.sendFirstLoginProfileReminderWhatsapp(claimed, '/');
                if (!sent) {
                    await User.updateOne(
                        { _id: claimed._id },
                        { $set: { profileReminderWhatsappSent: false } }
                    ).catch(() => {});
                }
            }
        } catch (err) {
            console.error('[PROFILE REMINDER CRON] Error:', err);
        } finally {
            isRunning = false;
        }
    });
};
