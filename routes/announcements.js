const express = require('express');
const mongoose = require('mongoose');
const { studentRosterFilter } = require('../services/portalAccess');

function createAnnouncementRouter({
    User,
    Subject,
    Department,
    Section,
    Announcement,
    Notification,
    requireLogin
}) {
    const router = express.Router();
    router.use(requireLogin);

    router.get('/announcements', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId)
                .select('role department year semester section');
            if (!user) return res.status(401).json({ error: 'Please login first' });

            const filter = { $or: [{ audience: 'all' }] };
            if (user.role === 'admin') {
                delete filter.$or;
            } else {
                if (user.department) {
                    filter.$or.push({ audience: 'department', department: user.department });
                    if (user.section) {
                        filter.$or.push({
                            audience: 'section',
                            department: user.department,
                            section: user.section,
                            year: user.year,
                            semester: user.semester
                        });
                    }
                }

                const subjectFilter = user.role === 'faculty'
                    ? { active: true, facultyIds: user._id }
                    : {
                        active: true,
                        department: user.department,
                        year: { $in: ['', user.year] },
                        semester: { $in: ['', user.semester] },
                        section: { $in: ['', user.section || ''] }
                    };
                const subjectIds = await Subject.find(subjectFilter).distinct('_id');
                if (subjectIds.length) {
                    filter.$or.push({ audience: 'subject', subjectId: { $in: subjectIds } });
                }
            }

            const now = new Date();
            const announcements = await Announcement.find({
                ...filter,
                $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }]
            })
                .populate('publishedBy', 'name')
                .populate('subjectId', 'name code')
                .sort({ publishedAt: -1 })
                .limit(200)
                .lean();
            return res.json(announcements);
        } catch (error) {
            console.error('Announcement list error:', error);
            return res.status(500).json({ error: 'Unable to load announcements right now' });
        }
    });

    router.post('/announcements', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId).select('role department');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            if (!['admin', 'faculty'].includes(user.role)) {
                return res.status(403).json({ error: 'Faculty or administrator access is required' });
            }

            const body = req.body || {};
            const title = typeof body.title === 'string' ? body.title.trim() : '';
            const content = typeof body.body === 'string' ? body.body.trim() : '';
            const audience = typeof body.audience === 'string' ? body.audience : '';
            if (!title || title.length > 160 || !content || content.length > 10000) {
                return res.status(400).json({ error: 'Provide a title and announcement text within the allowed length' });
            }
            if (!['all', 'department', 'section', 'subject'].includes(audience)) {
                return res.status(400).json({ error: 'Choose a valid announcement audience' });
            }
            if (user.role === 'faculty' && audience !== 'subject') {
                return res.status(403).json({ error: 'Faculty can only publish to assigned subjects' });
            }

            let department = '';
            let section = '';
            let year = '';
            let semester = '';
            let subject = null;
            if (audience === 'department' || audience === 'section') {
                department = typeof body.department === 'string' ? body.department.trim() : '';
                if (!department || department.length > 100) {
                    return res.status(400).json({ error: 'Choose a valid department' });
                }
                const activeDepartment = await Department.findOne({ name: department, active: true }).select('_id name');
                if (!activeDepartment) return res.status(400).json({ error: 'Choose an active department' });

                if (audience === 'section') {
                    section = typeof body.section === 'string' ? body.section.trim() : '';
                    year = typeof body.year === 'string' ? body.year.trim() : '';
                    semester = typeof body.semester === 'string' ? body.semester.trim() : '';
                    if (!section || section.length > 30 || !year || year.length > 20 || !semester || semester.length > 20) {
                        return res.status(400).json({ error: 'Choose a section, year, and semester' });
                    }
                    const activeSection = await Section.findOne({
                        departmentId: activeDepartment._id,
                        name: section,
                        year,
                        semester,
                        active: true
                    }).select('_id');
                    if (!activeSection) return res.status(400).json({ error: 'Choose an active section in this department' });
                }
            }
            if (audience === 'subject') {
                if (!mongoose.isValidObjectId(body.subjectId)) {
                    return res.status(400).json({ error: 'Choose a valid subject' });
                }
                const subjectFilter = { _id: body.subjectId, active: true };
                if (user.role === 'faculty') subjectFilter.facultyIds = user._id;
                subject = await Subject.findOne(subjectFilter);
                if (!subject) return res.status(404).json({ error: 'Assigned subject not found' });
            }

            let expiresAt = null;
            if (body.expiresAt !== undefined && body.expiresAt !== '') {
                expiresAt = new Date(body.expiresAt);
                if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
                    return res.status(400).json({ error: 'Expiry must be a valid future date and time' });
                }
            }

            const announcement = await Announcement.create({
                title,
                body: content,
                audience,
                department,
                section,
                year,
                semester,
                subjectId: subject?._id || null,
                publishedBy: user._id,
                publishedAt: new Date(),
                expiresAt
            });

            let recipientFilter = {};
            if (audience === 'department') recipientFilter = { department };
            if (audience === 'section') recipientFilter = { department, section, year, semester };
            if (audience === 'subject') recipientFilter = studentRosterFilter(subject);

            try {
                const cursor = User.find(recipientFilter).select('_id').lean().cursor();
                let batch = [];
                for await (const recipient of cursor) {
                    batch.push({
                        userId: recipient._id,
                        category: 'announcement',
                        title,
                        body: content.slice(0, 2000),
                        relatedType: 'announcement',
                        relatedId: announcement._id
                    });
                    if (batch.length >= 500) {
                        await Notification.insertMany(batch);
                        batch = [];
                    }
                }
                if (batch.length) await Notification.insertMany(batch);
            } catch (error) {
                console.error('Announcement notification creation error:', error);
                return res.status(500).json({
                    error: 'The announcement was saved, but notifications could not be created. Please contact an administrator.'
                });
            }

            const populated = await Announcement.findById(announcement._id)
                .populate('publishedBy', 'name')
                .populate('subjectId', 'name code')
                .lean();
            return res.status(201).json(populated);
        } catch (error) {
            console.error('Announcement creation error:', error);
            return res.status(500).json({ error: 'Unable to publish this announcement right now' });
        }
    });

    router.get('/notifications', async (req, res) => {
        if (req.query.unreadOnly !== undefined &&
            !['true', 'false'].includes(req.query.unreadOnly)) {
            return res.status(400).json({ error: 'unreadOnly must be true or false' });
        }
        try {
            const userId = req.session.userId;
            const filter = { userId };
            if (req.query.unreadOnly === 'true') filter.readAt = null;
            const [notifications, unreadCount] = await Promise.all([
                Notification.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
                Notification.countDocuments({ userId, readAt: null })
            ]);
            return res.json({ notifications, unreadCount });
        } catch (error) {
            console.error('Notification list error:', error);
            return res.status(500).json({ error: 'Unable to load notifications right now' });
        }
    });

    router.patch('/notifications/read-all', async (req, res) => {
        try {
            const result = await Notification.updateMany(
                { userId: req.session.userId, readAt: null },
                { $set: { readAt: new Date() } }
            );
            return res.json({ success: true, updated: result.modifiedCount });
        } catch (error) {
            console.error('Notification read-all error:', error);
            return res.status(500).json({ error: 'Unable to update notifications right now' });
        }
    });

    router.patch('/notifications/:notificationId/read', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.notificationId)) {
            return res.status(400).json({ error: 'Choose a valid notification' });
        }
        try {
            const notification = await Notification.findOneAndUpdate(
                { _id: req.params.notificationId, userId: req.session.userId },
                { $set: { readAt: new Date() } },
                { returnDocument: 'after' }
            );
            if (!notification) return res.status(404).json({ error: 'Notification not found' });
            return res.json(notification);
        } catch (error) {
            console.error('Notification read update error:', error);
            return res.status(500).json({ error: 'Unable to update this notification right now' });
        }
    });

    return router;
}

module.exports = { createAnnouncementRouter };
