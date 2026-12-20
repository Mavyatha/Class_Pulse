const express = require('express');
const mongoose = require('mongoose');
const { normalizeTimetableSlots, TimetableValidationError } = require('../services/timetableValidation');

function createAdminRouter({ User, Timetable, requireLogin, requireAdmin }) {
    const router = express.Router();
    router.use(requireLogin, requireAdmin);

    router.get('/users/:userId/timetable', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.userId)) {
            return res.status(400).json({ error: 'Choose a valid user' });
        }
        try {
            const user = await User.findById(req.params.userId)
                .select('name email rollNumber department year semester section role');
            if (!user) return res.status(404).json({ error: 'User not found' });
            const timetable = await Timetable.find({ userId: user._id }).sort({ day: 1 });
            return res.json({ user, timetable });
        } catch (error) {
            console.error('Admin timetable read error:', error);
            return res.status(500).json({ error: 'Unable to load this timetable right now' });
        }
    });

    router.put('/users/:userId/timetable', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.userId)) {
            return res.status(400).json({ error: 'Choose a valid user' });
        }
        const { day, slots } = req.body || {};
        let normalizedSlots;
        try {
            normalizedSlots = normalizeTimetableSlots(day, slots);
        } catch (error) {
            if (error instanceof TimetableValidationError) {
                return res.status(400).json({ error: error.message });
            }
            console.error('Admin timetable validation error:', error);
            return res.status(500).json({ error: 'Unable to validate this timetable right now' });
        }

        try {
            const user = await User.findById(req.params.userId).select('_id');
            if (!user) return res.status(404).json({ error: 'User not found' });
            const timetable = await Timetable.findOneAndUpdate(
                { userId: user._id, day },
                { $set: { slots: normalizedSlots } },
                { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
            );
            return res.json({ success: true, timetable });
        } catch (error) {
            console.error('Admin timetable save error:', error);
            return res.status(500).json({ error: 'Unable to save this timetable right now' });
        }
    });

    return router;
}

module.exports = { createAdminRouter };
