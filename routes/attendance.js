const express = require('express');
const mongoose = require('mongoose');
const { Attendance, Subject, Notification } = require('../models/portal');
const { findManageableSubject, studentRosterFilter } = require('../services/portalAccess');
const { createAttendanceShortageNotifications } = require('../services/attendanceNotifications');

const ATTENDANCE_THRESHOLD = 75;
const VALID_STATUSES = ['present', 'absent', 'excused'];

function startOfUtcDay(value) {
    return new Date(`${value}T00:00:00.000Z`);
}

function getAttendanceRate(present, absent) {
    const conducted = present + absent;
    return conducted ? (present / conducted) * 100 : null;
}

function classesToAttend(present, absent) {
    const conducted = present + absent;
    if (!conducted || present / conducted >= ATTENDANCE_THRESHOLD / 100) return 0;
    return Math.ceil(
        (ATTENDANCE_THRESHOLD / 100 * conducted - present) /
        (1 - ATTENDANCE_THRESHOLD / 100)
    );
}

function createAttendanceRouter({ User, requireLogin }) {
    const router = express.Router();
    router.use(requireLogin);

    router.get('/summary', async (req, res) => {
        try {
            const records = await Attendance.find({ studentId: req.session.userId })
                .populate('subjectId', 'code name')
                .sort({ date: -1 })
                .limit(5000);
            const subjects = new Map();
            const months = new Map();
            const calendar = [];
            let present = 0;
            let absent = 0;
            let excused = 0;

            for (const record of records) {
                if (record.status === 'excused') {
                    excused += 1;
                } else if (record.status === 'present') {
                    present += 1;
                } else {
                    absent += 1;
                }

                const subjectId = record.subjectId?._id?.toString() || 'unknown';
                const subject = subjects.get(subjectId) || {
                    subjectId,
                    code: record.subjectId?.code || '—',
                    name: record.subjectId?.name || 'Unknown subject',
                    present: 0,
                    absent: 0,
                    excused: 0
                };
                subject[record.status] += 1;
                subjects.set(subjectId, subject);

                const month = record.date.toISOString().slice(0, 7);
                const monthly = months.get(month) || { month, present: 0, absent: 0, excused: 0 };
                monthly[record.status] += 1;
                months.set(month, monthly);
                calendar.push({
                    id: String(record._id),
                    date: record.date.toISOString().slice(0, 10),
                    status: record.status,
                    subjectId,
                    subject: subject.name
                });
            }

            const subjectSummaries = [...subjects.values()].map(subject => {
                const rate = getAttendanceRate(subject.present, subject.absent);
                return {
                    ...subject,
                    conducted: subject.present + subject.absent,
                    percentage: rate,
                    belowThreshold: rate !== null && rate < ATTENDANCE_THRESHOLD,
                    classesToAttend: classesToAttend(subject.present, subject.absent)
                };
            });
            const rate = getAttendanceRate(present, absent);
            return res.json({
                overall: {
                    present,
                    absent,
                    excused,
                    conducted: present + absent,
                    percentage: rate,
                    belowThreshold: rate !== null && rate < ATTENDANCE_THRESHOLD,
                    classesToAttend: classesToAttend(present, absent)
                },
                subjects: subjectSummaries,
                monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
                calendar
            });
        } catch (error) {
            console.error('Attendance summary error:', error);
            return res.status(500).json({ error: 'Unable to load attendance right now' });
        }
    });

    router.get('/roster/:subjectId', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.subjectId)) {
            return res.status(400).json({ error: 'Choose a valid subject' });
        }
        try {
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: req.params.subjectId
            });
            if (access.error) return res.status(access.status).json({ error: access.error });
            const students = await User.find(studentRosterFilter(access.subject))
                .select('name email rollNumber department year semester section')
                .sort({ rollNumber: 1 })
                .limit(1000);
            return res.json(students);
        } catch (error) {
            console.error('Attendance roster error:', error);
            return res.status(500).json({ error: 'Unable to load this subject roster right now' });
        }
    });

    router.post('/sessions', async (req, res) => {
        const { subjectId, date, sessionKey = 'default', records } = req.body || {};
        if (!mongoose.isValidObjectId(subjectId) ||
            typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            typeof sessionKey !== 'string' || !sessionKey.trim() || sessionKey.length > 40 ||
            !Array.isArray(records) || !records.length || records.length > 500) {
            return res.status(400).json({ error: 'Provide a subject, date, session, and attendance records' });
        }
        const classDate = startOfUtcDay(date);
        if (Number.isNaN(classDate.getTime()) || classDate.toISOString().slice(0, 10) !== date) {
            return res.status(400).json({ error: 'Choose a valid attendance date' });
        }

        const seen = new Set();
        for (const record of records) {
            if (!record || !mongoose.isValidObjectId(record.studentId) ||
                !VALID_STATUSES.includes(record.status) ||
                (record.note !== undefined &&
                    (typeof record.note !== 'string' || record.note.length > 500)) ||
                seen.has(String(record.studentId))) {
                return res.status(400).json({ error: 'Each student must have one valid attendance status and note' });
            }
            seen.add(String(record.studentId));
        }

        try {
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId
            });
            if (access.error) return res.status(access.status).json({ error: access.error });

            const rosterCount = await User.countDocuments({
                ...studentRosterFilter(access.subject),
                _id: { $in: records.map(record => record.studentId) }
            });
            if (rosterCount !== records.length) {
                return res.status(400).json({ error: 'Attendance may only be marked for students in this subject roster' });
            }

            await Attendance.bulkWrite(records.map(record => ({
                updateOne: {
                    filter: {
                        studentId: record.studentId,
                        subjectId,
                        date: classDate,
                        sessionKey: sessionKey.trim()
                    },
                    update: {
                        $set: {
                            status: record.status,
                            markedBy: req.session.userId,
                            note: typeof record.note === 'string' ? record.note.trim().slice(0, 500) : ''
                        }
                    },
                    upsert: true
                }
            })));
            try {
                await createAttendanceShortageNotifications({
                    Attendance,
                    Notification,
                    subject: access.subject,
                    studentIds: records.map(record => record.studentId)
                });
            } catch (error) {
                console.error('Attendance shortage notification error:', error);
                return res.status(500).json({
                    error: 'Attendance was saved, but shortage alerts could not be created.'
                });
            }
            return res.json({ success: true, saved: records.length });
        } catch (error) {
            console.error('Attendance session save error:', error);
            return res.status(500).json({ error: 'Unable to save attendance right now' });
        }
    });

    router.get('/reports', async (req, res) => {
        try {
            const actor = await User.findById(req.session.userId).select('role');
            if (!actor || !['admin', 'faculty'].includes(actor.role || 'student')) {
                return res.status(403).json({ error: 'You do not have permission to view attendance reports' });
            }
            for (const dateField of ['from', 'to']) {
                if (req.query[dateField] !== undefined) {
                    if (typeof req.query[dateField] !== 'string' ||
                        !/^\d{4}-\d{2}-\d{2}$/.test(req.query[dateField])) {
                        return res.status(400).json({ error: 'Report dates must use YYYY-MM-DD format' });
                    }
                    const parsedDate = startOfUtcDay(req.query[dateField]);
                    if (Number.isNaN(parsedDate.getTime()) ||
                        parsedDate.toISOString().slice(0, 10) !== req.query[dateField]) {
                        return res.status(400).json({ error: 'Choose a valid report date' });
                    }
                }
            }

            let subjectFilter = {};
            if (actor.role === 'faculty') subjectFilter.facultyIds = req.session.userId;
            if (req.query.subjectId !== undefined) {
                if (!mongoose.isValidObjectId(req.query.subjectId)) {
                    return res.status(400).json({ error: 'Choose a valid subject' });
                }
                subjectFilter._id = req.query.subjectId;
            }
            if (actor.role === 'admin' && req.query.department !== undefined) {
                if (typeof req.query.department !== 'string' ||
                    !req.query.department.trim() || req.query.department.trim().length > 100) {
                    return res.status(400).json({ error: 'Choose a valid department' });
                }
                subjectFilter.department = req.query.department.trim();
            }
            if (actor.role === 'admin' && req.query.section !== undefined) {
                if (typeof req.query.section !== 'string' ||
                    !req.query.section.trim() || req.query.section.trim().length > 30) {
                    return res.status(400).json({ error: 'Choose a valid section' });
                }
                subjectFilter.section = req.query.section.trim();
            }

            const subjectIds = (await Subject.find(subjectFilter).distinct('_id'));
            if (actor.role === 'faculty' && req.query.subjectId && !subjectIds.length) {
                return res.status(403).json({ error: 'You do not have permission to view this subject report' });
            }
            if (!subjectIds.length) return res.json([]);
            const filter = { subjectId: { $in: subjectIds } };
            if (req.query.from || req.query.to) {
                filter.date = {};
                if (req.query.from && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)) {
                    filter.date.$gte = startOfUtcDay(req.query.from);
                }
                if (req.query.to && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)) {
                    filter.date.$lt = new Date(startOfUtcDay(req.query.to).getTime() + 86400000);
                }
            }
            const attendance = await Attendance.find(filter)
                .populate('studentId', 'name rollNumber department year semester section')
                .populate('subjectId', 'code name department section')
                .sort({ date: -1 })
                .limit(10000);
            return res.json(attendance);
        } catch (error) {
            console.error('Attendance report error:', error);
            return res.status(500).json({ error: 'Unable to load attendance reports right now' });
        }
    });

    return router;
}

module.exports = { createAttendanceRouter, classesToAttend, getAttendanceRate };
