const express = require('express');
const mongoose = require('mongoose');
const {
    Subject,
    FacultyProfile,
    Department,
    Section
} = require('../models/portal');
const { createRequireRole } = require('../auth/authorization');
const { findActiveCohort } = require('../services/cohortEnrollment');

const ROLES = ['student', 'faculty', 'admin', 'clubCoordinator'];

function isObjectId(value) {
    return typeof value === 'string' && mongoose.isValidObjectId(value);
}

function normalizeText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function publicUser(user) {
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        rollNumber: user.rollNumber,
        department: user.department,
        year: user.year,
        semester: user.semester,
        section: user.section || '',
        role: user.role || 'student'
    };
}

function createPortalRouter({ User, requireLogin }) {
    const router = express.Router();
    const requireAdmin = createRequireRole(User, 'admin');

    router.use(requireLogin);

    router.get('/departments', requireAdmin, async (req, res) => {
        try {
            return res.json(await Department.find({}).sort({ name: 1 }).limit(500));
        } catch (error) {
            console.error('Department list error:', error);
            return res.status(500).json({ error: 'Unable to load departments right now' });
        }
    });

    router.post('/departments', requireAdmin, async (req, res) => {
        const { name, code } = req.body || {};
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
            typeof code !== 'string' || !/^[A-Za-z0-9-]{2,20}$/.test(code.trim())) {
            return res.status(400).json({ error: 'Provide a department name and a 2–20 character code' });
        }
        try {
            const department = await Department.create({ name: name.trim(), code: code.trim().toUpperCase() });
            return res.status(201).json(department);
        } catch (error) {
            if (error.code === 11000) return res.status(409).json({ error: 'That department name or code already exists' });
            console.error('Department creation error:', error);
            return res.status(500).json({ error: 'Unable to create the department right now' });
        }
    });

    router.patch('/departments/:departmentId', requireAdmin, async (req, res) => {
        if (!isObjectId(req.params.departmentId)) {
            return res.status(400).json({ error: 'Choose a valid department' });
        }
        const { name, code, active } = req.body || {};
        const updates = {};
        if (name !== undefined) {
            if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
                return res.status(400).json({ error: 'Enter a valid department name' });
            }
            updates.name = name.trim();
        }
        if (code !== undefined) {
            if (typeof code !== 'string' || !/^[A-Za-z0-9-]{2,20}$/.test(code.trim())) {
                return res.status(400).json({ error: 'Enter a valid department code' });
            }
            updates.code = code.trim().toUpperCase();
        }
        if (active !== undefined) {
            if (typeof active !== 'boolean') return res.status(400).json({ error: 'Active must be true or false' });
            updates.active = active;
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({ error: 'Provide at least one department field to update' });
        }
        try {
            const department = await Department.findByIdAndUpdate(
                req.params.departmentId,
                { $set: updates },
                { returnDocument: 'after', runValidators: true }
            );
            if (!department) return res.status(404).json({ error: 'Department not found' });
            return res.json(department);
        } catch (error) {
            if (error.code === 11000) return res.status(409).json({ error: 'That department name or code already exists' });
            console.error('Department update error:', error);
            return res.status(500).json({ error: 'Unable to update the department right now' });
        }
    });

    router.get('/sections', requireAdmin, async (req, res) => {
        try {
            const filter = {};
            if (req.query.departmentId !== undefined) {
                if (!isObjectId(req.query.departmentId)) {
                    return res.status(400).json({ error: 'Choose a valid department' });
                }
                filter.departmentId = req.query.departmentId;
            }
            for (const [field, maxLength] of [['year', 20], ['semester', 20]]) {
                const value = req.query[field];
                if (value !== undefined) {
                    if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
                        return res.status(400).json({ error: `Choose a valid ${field}` });
                    }
                    filter[field] = value.trim();
                }
            }
            const sections = await Section.find(filter)
                .populate('departmentId', 'name code')
                .sort({ year: 1, semester: 1, name: 1 })
                .limit(1000);
            return res.json(sections);
        } catch (error) {
            console.error('Section list error:', error);
            return res.status(500).json({ error: 'Unable to load sections right now' });
        }
    });

    router.post('/sections', requireAdmin, async (req, res) => {
        const body = req.body || {};
        if (typeof body.name !== 'string' || body.name.trim().length > 30 ||
            typeof body.year !== 'string' || body.year.trim().length > 20 ||
            typeof body.semester !== 'string' || body.semester.trim().length > 20) {
            return res.status(400).json({ error: 'Section fields must be text within the allowed lengths' });
        }
        const name = normalizeText(body.name, 30);
        const year = normalizeText(body.year, 20);
        const semester = normalizeText(body.semester, 20);
        if (!isObjectId(body.departmentId) || !name || !year || !semester) {
            return res.status(400).json({ error: 'Provide a department, section, year, and semester' });
        }
        try {
            const department = await Department.findOne({ _id: body.departmentId, active: true });
            if (!department) return res.status(400).json({ error: 'Choose an active department' });
            const section = await Section.create({
                departmentId: department._id,
                name,
                year,
                semester
            });
            return res.status(201).json(section);
        } catch (error) {
            if (error.code === 11000) return res.status(409).json({ error: 'That section already exists for this cohort' });
            console.error('Section creation error:', error);
            return res.status(500).json({ error: 'Unable to create the section right now' });
        }
    });

    router.patch('/sections/:sectionId', requireAdmin, async (req, res) => {
        if (!isObjectId(req.params.sectionId)) {
            return res.status(400).json({ error: 'Choose a valid section' });
        }
        const body = req.body || {};
        const updates = {};
        for (const [field, maxLength] of Object.entries({ name: 30, year: 20, semester: 20 })) {
            if (body[field] === undefined) continue;
            if (typeof body[field] !== 'string' || body[field].trim().length > maxLength) {
                return res.status(400).json({ error: `${field} must be text within ${maxLength} characters` });
            }
            const value = normalizeText(body[field], maxLength);
            if (!value) return res.status(400).json({ error: `${field} is required` });
            updates[field] = value;
        }
        if (body.departmentId !== undefined) {
            if (!isObjectId(body.departmentId)) return res.status(400).json({ error: 'Choose a valid department' });
            try {
                const department = await Department.findOne({ _id: body.departmentId, active: true });
                if (!department) return res.status(400).json({ error: 'Choose an active department' });
                updates.departmentId = department._id;
            } catch (error) {
                console.error('Section department lookup error:', error);
                return res.status(500).json({ error: 'Unable to validate this department right now' });
            }
        }
        if (body.active !== undefined) {
            if (typeof body.active !== 'boolean') return res.status(400).json({ error: 'Active must be true or false' });
            updates.active = body.active;
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({ error: 'Provide at least one section field to update' });
        }
        try {
            const section = await Section.findByIdAndUpdate(
                req.params.sectionId,
                { $set: updates },
                { returnDocument: 'after', runValidators: true }
            );
            if (!section) return res.status(404).json({ error: 'Section not found' });
            return res.json(section);
        } catch (error) {
            if (error.code === 11000) return res.status(409).json({ error: 'That section already exists for this cohort' });
            console.error('Section update error:', error);
            return res.status(500).json({ error: 'Unable to update the section right now' });
        }
    });

    router.get('/users', requireAdmin, async (req, res) => {
        try {
            const role = req.query.role;
            if (role !== undefined && !ROLES.includes(role)) {
                return res.status(400).json({ error: 'Choose a valid user role' });
            }

            const filter = role ? { role } : {};
            const users = await User.find(filter)
                .select('name email rollNumber department year semester section role')
                .sort({ name: 1 })
                .limit(500);
            return res.json(users.map(publicUser));
        } catch (error) {
            console.error('Portal user list error:', error);
            return res.status(500).json({ error: 'Unable to load users right now' });
        }
    });

    router.patch('/users/:userId/role', requireAdmin, async (req, res) => {
        const { userId } = req.params;
        const { role } = req.body || {};
        if (!isObjectId(userId) || !ROLES.includes(role)) {
            return res.status(400).json({ error: 'Choose a valid user and role' });
        }

        try {
            const target = await User.findById(userId);
            if (!target) {
                return res.status(404).json({ error: 'User not found' });
            }
            if ((target.role || 'student') === 'admin' && role !== 'admin') {
                const adminCount = await User.countDocuments({ role: 'admin' });
                if (adminCount <= 1) {
                    return res.status(409).json({ error: 'The last administrator cannot be demoted' });
                }
            }

            target.role = role;
            await target.save();
            if (role === 'faculty') {
                await FacultyProfile.findOneAndUpdate(
                    { userId: target._id },
                    { $setOnInsert: { department: target.department } },
                    { upsert: true, returnDocument: 'after', runValidators: true }
                );
            } else {
                await FacultyProfile.deleteOne({ userId: target._id });
            }
            return res.json({ success: true, user: publicUser(target) });
        } catch (error) {
            console.error('Portal role update error:', error);
            return res.status(500).json({ error: 'Unable to update the user role right now' });
        }
    });

    router.patch('/users/:userId/cohort', requireAdmin, async (req, res) => {
        const { userId } = req.params;
        const { departmentId, year, semester, section } = req.body || {};
        if (!isObjectId(userId) || !isObjectId(departmentId) ||
            typeof year !== 'string' || !year.trim() || year.trim().length > 20 ||
            typeof semester !== 'string' || !semester.trim() || semester.trim().length > 20 ||
            typeof section !== 'string' || !section.trim() || section.trim().length > 30) {
            return res.status(400).json({ error: 'Choose a valid student and active cohort' });
        }

        try {
            const target = await User.findById(userId);
            if (!target) return res.status(404).json({ error: 'User not found' });
            if ((target.role || 'student') !== 'student') {
                return res.status(409).json({ error: 'Only student accounts can be assigned a cohort' });
            }

            const cohort = await findActiveCohort({
                Department,
                Section,
                departmentId,
                year: year.trim(),
                semester: semester.trim(),
                section: section.trim()
            });
            if (!cohort) {
                return res.status(400).json({ error: 'Choose an active section in the selected department and cohort' });
            }

            target.department = cohort.department.name;
            target.year = year.trim();
            target.semester = semester.trim();
            target.section = cohort.section.name;
            await target.save();
            return res.json({ success: true, user: publicUser(target) });
        } catch (error) {
            console.error('Portal cohort update error:', error);
            return res.status(500).json({ error: 'Unable to update the student cohort right now' });
        }
    });

    router.get('/subjects', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId)
                .select('role department year semester section');
            if (!user) {
                return res.status(401).json({ error: 'Please login first' });
            }

            let filter;
            if (user.role === 'admin') {
                filter = {};
            } else if (user.role === 'faculty') {
                filter = { facultyIds: user._id };
            } else {
                filter = {
                    active: true,
                    department: user.department,
                    year: { $in: ['', user.year] },
                    semester: { $in: ['', user.semester] },
                    section: { $in: ['', user.section || ''] }
                };
            }

            const subjects = await Subject.find(filter)
                .populate('facultyIds', 'name')
                .sort({ code: 1, name: 1 })
                .limit(500);
            return res.json(subjects);
        } catch (error) {
            console.error('Portal subject list error:', error);
            return res.status(500).json({ error: 'Unable to load subjects right now' });
        }
    });

    router.post('/subjects', requireAdmin, async (req, res) => {
        const body = req.body || {};
        const textLimits = { code: 30, name: 120, department: 100, year: 20, semester: 20, section: 30 };
        if (Object.entries(textLimits).some(([field, maxLength]) =>
            body[field] !== undefined &&
            (typeof body[field] !== 'string' || body[field].trim().length > maxLength)
        )) {
            return res.status(400).json({ error: 'Subject text fields exceed their allowed lengths' });
        }
        const code = normalizeText(body.code, 30);
        const name = normalizeText(body.name, 120);
        const department = normalizeText(body.department, 100);
        const year = normalizeText(body.year, 20);
        const semester = normalizeText(body.semester, 20);
        const section = normalizeText(body.section, 30);
        const facultyIds = body.facultyIds === undefined ? [] : body.facultyIds;
        const credits = body.credits === undefined ? 0 : Number(body.credits);

        if (!code || !name || !department ||
            !Number.isFinite(credits) || credits < 0 || credits > 30 ||
            !Array.isArray(facultyIds) || facultyIds.some(id => !isObjectId(id))) {
            return res.status(400).json({ error: 'Provide valid subject details and faculty assignments' });
        }

        try {
            const facultyCount = await User.countDocuments({
                _id: { $in: facultyIds },
                role: 'faculty'
            });
            if (facultyCount !== new Set(facultyIds.map(String)).size) {
                return res.status(400).json({ error: 'Every assigned user must have the faculty role' });
            }

            const subject = await Subject.create({
                code,
                name,
                department,
                year,
                semester,
                section,
                credits,
                facultyIds
            });
            return res.status(201).json(subject);
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ error: 'That subject already exists for this cohort' });
            }
            console.error('Portal subject creation error:', error);
            return res.status(500).json({ error: 'Unable to create the subject right now' });
        }
    });

    router.patch('/subjects/:subjectId', requireAdmin, async (req, res) => {
        if (!isObjectId(req.params.subjectId)) {
            return res.status(400).json({ error: 'Choose a valid subject' });
        }
        const body = req.body || {};
        const updates = {};
        const textFields = {
            code: 30,
            name: 120,
            department: 100,
            year: 20,
            semester: 20,
            section: 30
        };
        for (const [field, maxLength] of Object.entries(textFields)) {
            if (body[field] === undefined) continue;
            if (typeof body[field] !== 'string' || body[field].trim().length > maxLength) {
                return res.status(400).json({ error: `${field} must be text within ${maxLength} characters` });
            }
            const value = normalizeText(body[field], maxLength);
            if (!value && ['code', 'name', 'department'].includes(field)) {
                return res.status(400).json({ error: `${field} is required` });
            }
            updates[field] = value;
        }
        if (body.credits !== undefined) {
            const credits = Number(body.credits);
            if (!Number.isFinite(credits) || credits < 0 || credits > 30) {
                return res.status(400).json({ error: 'Credits must be between 0 and 30' });
            }
            updates.credits = credits;
        }
        if (body.active !== undefined) {
            if (typeof body.active !== 'boolean') {
                return res.status(400).json({ error: 'Active must be true or false' });
            }
            updates.active = body.active;
        }
        if (body.facultyIds !== undefined) {
            if (!Array.isArray(body.facultyIds) || body.facultyIds.some(id => !isObjectId(id))) {
                return res.status(400).json({ error: 'Faculty assignments must be valid user IDs' });
            }
            updates.facultyIds = body.facultyIds;
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({ error: 'Provide at least one subject field to update' });
        }

        try {
            if (updates.facultyIds) {
                const uniqueFacultyIds = [...new Set(updates.facultyIds.map(String))];
                const facultyCount = await User.countDocuments({
                    _id: { $in: uniqueFacultyIds },
                    role: 'faculty'
                });
                if (facultyCount !== uniqueFacultyIds.length) {
                    return res.status(400).json({ error: 'Every assigned user must have the faculty role' });
                }
            }
            const subject = await Subject.findByIdAndUpdate(
                req.params.subjectId,
                { $set: updates },
                { returnDocument: 'after', runValidators: true }
            );
            if (!subject) {
                return res.status(404).json({ error: 'Subject not found' });
            }
            return res.json(subject);
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ error: 'That subject already exists for this cohort' });
            }
            console.error('Portal subject update error:', error);
            return res.status(500).json({ error: 'Unable to update the subject right now' });
        }
    });

    return router;
}

module.exports = { createPortalRouter };
