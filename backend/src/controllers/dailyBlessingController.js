const DailyBlessing = require('../models/DailyBlessing');
const { nowInTimezone, isValidTimezone } = require('../utils/timezoneUtils');

/**
 * Enforce mutually exclusive schedule condition: either 'dayWise' (Mon-Sun) or 'dateRange' (start-end).
 */
const normalizeSchedulePayload = (body) => {
    const scheduleType = body.scheduleType === 'dayWise' ? 'dayWise' : 'dateRange';

    if (scheduleType === 'dayWise') {
        const rawDays = Array.isArray(body.daysOfWeek) ? body.daysOfWeek : [];
        const uniqueDays = [...new Set(
            rawDays
                .map((d) => Number(d))
                .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )];

        if (uniqueDays.length === 0) {
            return { error: 'Please select at least one day (Monday to Sunday) for Day Wise schedule' };
        }

        return {
            scheduleType: 'dayWise',
            daysOfWeek: uniqueDays,
            startDate: null,
            endDate: null
        };
    }

    if (!body.startDate || !body.endDate) {
        return { error: 'Start date and end date are required for Date Range schedule' };
    }

    const start = new Date(body.startDate);
    const end = new Date(body.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return { error: 'Invalid start date or end date' };
    }
    if (start > end) {
        return { error: 'Start date must be on or before end date' };
    }

    return {
        scheduleType: 'dateRange',
        startDate: start,
        endDate: end,
        daysOfWeek: []
    };
};

// Public API
exports.getTodayBlessing = async (req, res) => {
    try {
        const tz = isValidTimezone(req.query.tz) ? req.query.tz : 'Asia/Kolkata';
        const nowTz = nowInTimezone(tz);
        const today = nowTz.clone().startOf('day').toDate();
        const endOfToday = nowTz.clone().endOf('day').toDate();
        const todayDayOfWeek = nowTz.day(); // 0 (Sunday) - 6 (Saturday)
        const todayDateStr = nowTz.format('YYYY-MM-DD');

        // Find the active blessing for today (matches either Date Range OR Day Wise, never mixing conditions)
        const blessing = await DailyBlessing.findOne({
            status: 'Published',
            $or: [
                {
                    scheduleType: { $ne: 'dayWise' },
                    startDate: { $lte: endOfToday },
                    endDate: { $gte: today }
                },
                {
                    scheduleType: 'dayWise',
                    daysOfWeek: todayDayOfWeek
                }
            ]
        })
        .sort({ isSpecialOccasion: -1, priority: -1, updatedAt: -1 })
        .lean();

        if (!blessing) {
            return res.status(200).json({
                success: true,
                blessing: null,
                message: "No blessing scheduled for today"
            });
        }

        // Cache up to 1 hour, but expire at local midnight for the requested timezone
        const secondsUntilMidnight = Math.floor((endOfToday.getTime() - nowTz.valueOf()) / 1000);
        const cacheSeconds = Math.max(1, Math.min(3600, secondsUntilMidnight));
        res.set('Cache-Control', `public, max-age=${cacheSeconds}`);

        return res.status(200).json({
            success: true,
            blessing: {
                id: blessing._id,
                date: todayDateStr,
                title: blessing.title,
                greeting: blessing.greeting,
                deityName: blessing.deityName,
                message: blessing.message,
                mantra: blessing.mantra,
                imageUrl: blessing.imageUrl,
                shareImageUrl: blessing.shareImageUrl,
                deepLink: `https://way2astro.com/blessing?id=${blessing._id}` // App links compatible format
            }
        });
    } catch (error) {
        console.error('Error fetching today blessing:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

// Admin APIs
exports.createBlessing = async (req, res) => {
    try {
        const normalizedSchedule = normalizeSchedulePayload(req.body);
        if (normalizedSchedule.error) {
            return res.status(400).json({ success: false, message: normalizedSchedule.error });
        }

        const payload = {
            ...req.body,
            ...normalizedSchedule,
            createdBy: req.user.id
        };
        delete payload._id;

        if (payload.status === 'Published') {
            payload.publishedAt = Date.now();
        }

        const blessing = await DailyBlessing.create(payload);
        res.status(201).json({ success: true, data: blessing });
    } catch (error) {
        console.error('Error creating blessing:', error);
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.getAdminBlessings = async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 20;
        const startIndex = (page - 1) * limit;

        const total = await DailyBlessing.countDocuments();
        
        const blessings = await DailyBlessing.find()
            .populate('createdBy', 'name email')
            .sort({ startDate: -1, priority: -1, updatedAt: -1 })
            .skip(startIndex)
            .limit(limit);

        res.status(200).json({
            success: true,
            count: blessings.length,
            total,
            pagination: {
                page,
                pages: Math.ceil(total / limit)
            },
            data: blessings
        });
    } catch (error) {
        console.error('Error fetching admin blessings:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

exports.getBlessing = async (req, res) => {
    try {
        const blessing = await DailyBlessing.findById(req.params.id);
        if (!blessing) {
            return res.status(404).json({ success: false, message: 'Blessing not found' });
        }
        res.status(200).json({ success: true, data: blessing });
    } catch (error) {
        console.error('Error fetching blessing:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

exports.updateBlessing = async (req, res) => {
    try {
        let blessing = await DailyBlessing.findById(req.params.id);
        
        if (!blessing) {
            return res.status(404).json({ success: false, message: 'Blessing not found' });
        }

        const updatePayload = { ...req.body };
        delete updatePayload._id;
        delete updatePayload.createdBy;

        const hasScheduleUpdate =
            updatePayload.scheduleType !== undefined ||
            updatePayload.daysOfWeek !== undefined ||
            updatePayload.startDate !== undefined ||
            updatePayload.endDate !== undefined;

        if (hasScheduleUpdate) {
            const mergedSchedule = {
                scheduleType: updatePayload.scheduleType ?? blessing.scheduleType ?? 'dateRange',
                daysOfWeek: updatePayload.daysOfWeek ?? blessing.daysOfWeek,
                startDate: updatePayload.startDate !== undefined ? updatePayload.startDate : blessing.startDate,
                endDate: updatePayload.endDate !== undefined ? updatePayload.endDate : blessing.endDate
            };
            const normalizedSchedule = normalizeSchedulePayload(mergedSchedule);
            if (normalizedSchedule.error) {
                return res.status(400).json({ success: false, message: normalizedSchedule.error });
            }
            Object.assign(updatePayload, normalizedSchedule);
        }

        if (updatePayload.status === 'Published' && blessing.status !== 'Published') {
            updatePayload.publishedAt = Date.now();
        }

        blessing = await DailyBlessing.findByIdAndUpdate(req.params.id, updatePayload, {
            new: true,
            runValidators: true
        });

        res.status(200).json({ success: true, data: blessing });
    } catch (error) {
        console.error('Error updating blessing:', error);
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.deleteBlessing = async (req, res) => {
    try {
        const blessing = await DailyBlessing.findById(req.params.id);
        
        if (!blessing) {
            return res.status(404).json({ success: false, message: 'Blessing not found' });
        }

        await blessing.deleteOne();
        res.status(200).json({ success: true, data: {} });
    } catch (error) {
        console.error('Error deleting blessing:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};
