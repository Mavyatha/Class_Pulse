const express = require('express');
const mongoose = require('mongoose');
const { Mark, Subject, GradingScheme } = require('../models/portal');
const { findManageableSubject, studentRosterFilter } = require('../services/portalAccess');

const CATEGORIES = ['sessional1', 'sessional2', 'assignment', 'quiz', 'midterm', 'semester'];

function calculateGrade(percentage, scheme) {
    if (!scheme) return null;
    const grades = [...scheme.grades].sort((a, b) => b.minimumPercentage - a.minimumPercentage);
    const match = grades.find(entry => percentage >= entry.minimumPercentage);
    return match ? { grade: match.grade, points: match.gradePoints } : null;
}

function validateMark(record) {
    return record &&
        mongoose.isValidObjectId(record.studentId) &&
        mongoose.isValidObjectId(record.subjectId) &&
        typeof record.semester === 'string' &&
        record.semester.trim().length > 0 && record.semester.trim().length <= 20 &&
        CATEGORIES.includes(record.category) &&
        typeof record.label === 'string' && record.label.trim().length > 0 &&
        record.label.trim().length <= 100 &&
        Number.isFinite(record.obtained) &&
        Number.isFinite(record.maximum) &&
        record.maximum > 0 &&
        record.obtained >= 0 &&
        record.obtained <= record.maximum &&
        (record.published === undefined || typeof record.published === 'boolean');
}

function createMarksRouter({ User, requireLogin, requireAdmin }) {
    const router = express.Router();
    router.use(requireLogin);

    router.get('/summary', async (req, res) => {
        if (req.query.semester !== undefined &&
            (typeof req.query.semester !== 'string' ||
                !req.query.semester.trim() || req.query.semester.trim().length > 20)) {
            return res.status(400).json({ error: 'Choose a valid semester' });
        }
        try {
            const user = await User.findById(req.session.userId).select('department');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const filter = { studentId: user._id, published: true };
            if (req.query.semester) filter.semester = req.query.semester.trim();
            const marks = await Mark.find(filter)
                .populate({
                    path: 'subjectId',
                    select: 'code name credits department gradingSchemeId',
                    populate: { path: 'gradingSchemeId' }
                })
                .sort({ semester: 1, createdAt: 1 })
                .limit(3000);

            const schemeCache = new Map();
            const groups = new Map();
            for (const mark of marks) {
                if (!mark.subjectId) continue;
                const subject = mark.subjectId;
                const key = `${mark.semester}:${subject._id}`;
                const group = groups.get(key) || {
                    semester: mark.semester,
                    subjectId: String(subject._id),
                    code: subject.code,
                    subject: subject.name,
                    credits: subject.credits || 0,
                    obtained: 0,
                    maximum: 0,
                    marks: [],
                    gradingScheme: subject.gradingSchemeId || null
                };
                group.obtained += mark.obtained;
                group.maximum += mark.maximum;
                group.marks.push({
                    id: String(mark._id),
                    category: mark.category,
                    label: mark.label,
                    obtained: mark.obtained,
                    maximum: mark.maximum,
                    updatedAt: mark.updatedAt || mark.createdAt
                });
                groups.set(key, group);
            }

            const subjects = [];
            for (const group of groups.values()) {
                const percentage = group.maximum ? (group.obtained / group.maximum) * 100 : null;
                let scheme = group.gradingScheme;
                delete group.gradingScheme;
                if (!scheme) {
                    const cacheKey = user.department || '';
                    if (!schemeCache.has(cacheKey)) {
                        schemeCache.set(
                            cacheKey,
                            await GradingScheme.findOne({ department: cacheKey, active: true })
                        );
                    }
                    scheme = schemeCache.get(cacheKey);
                }
                if (!scheme && !schemeCache.has('')) {
                    schemeCache.set('', await GradingScheme.findOne({ department: '', active: true }));
                }
                if (!scheme) scheme = schemeCache.get('');
                const grade = percentage === null ? null : calculateGrade(percentage, scheme);
                subjects.push({
                    ...group,
                    percentage,
                    grade: grade?.grade || null,
                    gradePoints: grade?.points ?? null
                });
            }

            const semesters = new Map();
            for (const subject of subjects) {
                const summary = semesters.get(subject.semester) || {
                    semester: subject.semester,
                    weightedPoints: 0,
                    gradedCredits: 0,
                    subjects: 0
                };
                if (subject.gradePoints !== null && subject.credits > 0) {
                    summary.weightedPoints += subject.gradePoints * subject.credits;
                    summary.gradedCredits += subject.credits;
                }
                summary.subjects += 1;
                semesters.set(subject.semester, summary);
            }
            const semesterSummaries = [...semesters.values()].map(item => ({
                semester: item.semester,
                sgpa: item.gradedCredits ? item.weightedPoints / item.gradedCredits : null,
                subjects: item.subjects
            }));
            const totalWeightedPoints = [...semesters.values()]
                .reduce((sum, item) => sum + item.weightedPoints, 0);
            const totalGradedCredits = [...semesters.values()]
                .reduce((sum, item) => sum + item.gradedCredits, 0);

            return res.json({
                subjects,
                semesters: semesterSummaries,
                cgpa: totalGradedCredits ? totalWeightedPoints / totalGradedCredits : null,
                gradingConfigured: subjects.some(subject => subject.gradePoints !== null)
            });
        } catch (error) {
            console.error('Marks summary error:', error);
            return res.status(500).json({ error: 'Unable to load marks right now' });
        }
    });

    router.get('/reports', async (req, res) => {
        if (req.query.semester !== undefined &&
            (typeof req.query.semester !== 'string' ||
                !req.query.semester.trim() || req.query.semester.trim().length > 20)) {
            return res.status(400).json({ error: 'Choose a valid semester' });
        }
        if (req.query.department !== undefined &&
            (typeof req.query.department !== 'string' ||
                !req.query.department.trim() || req.query.department.trim().length > 100)) {
            return res.status(400).json({ error: 'Choose a valid department' });
        }
        try {
            const user = await User.findById(req.session.userId).select('role');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const role = user.role || 'student';
            const filter = {};
            if (role === 'student') {
                filter.studentId = user._id;
                filter.published = true;
            } else if (role === 'faculty') {
                const subjectFilter = { facultyIds: user._id };
                if (req.query.subjectId) {
                    if (!mongoose.isValidObjectId(req.query.subjectId)) {
                        return res.status(400).json({ error: 'Choose a valid subject' });
                    }
                    subjectFilter._id = req.query.subjectId;
                }
                filter.subjectId = { $in: await Subject.find(subjectFilter).distinct('_id') };
            } else if (role === 'admin' && req.query.subjectId) {
                if (!mongoose.isValidObjectId(req.query.subjectId)) {
                    return res.status(400).json({ error: 'Choose a valid subject' });
                }
                filter.subjectId = req.query.subjectId;
            }
            if (req.query.semester) filter.semester = req.query.semester.trim();
            if (req.query.department && role === 'admin') {
                const users = await User.find({ department: req.query.department.trim() }).distinct('_id');
                filter.studentId = { $in: users };
            }

            const results = await Mark.find(filter)
                .populate('studentId', 'name rollNumber department year semester section')
                .populate('subjectId', 'code name credits department')
                .sort({ semester: 1, subjectId: 1, createdAt: -1 })
                .limit(10000);
            return res.json(results);
        } catch (error) {
            console.error('Marks report error:', error);
            return res.status(500).json({ error: 'Unable to load marks reports right now' });
        }
    });

    router.post('/bulk', async (req, res) => {
        const { records } = req.body || {};
        if (!Array.isArray(records) || !records.length || records.length > 500 ||
            records.some(record => !validateMark(record))) {
            return res.status(400).json({ error: 'Provide up to 500 valid mark records' });
        }
        const uniqueRecords = new Set(records.map(record => JSON.stringify([
            record.studentId,
            record.subjectId,
            record.semester.trim(),
            record.category,
            record.label.trim()
        ])));
        if (uniqueRecords.size !== records.length) {
            return res.status(400).json({ error: 'A student cannot have duplicate records for the same assessment' });
        }

        try {
            const subjects = [...new Set(records.map(record => String(record.subjectId)))];
            const subjectMap = new Map();
            for (const subjectId of subjects) {
                const access = await findManageableSubject({
                    User,
                    Subject,
                    userId: req.session.userId,
                    subjectId
                });
                if (access.error) return res.status(access.status).json({ error: access.error });
                subjectMap.set(subjectId, access.subject);
            }

            for (const [subjectId, subject] of subjectMap) {
                const subjectRecords = records.filter(record => String(record.subjectId) === subjectId);
                const studentIds = [...new Set(subjectRecords.map(record => String(record.studentId)))];
                const rosterCount = await User.countDocuments({
                    ...studentRosterFilter(subject),
                    _id: { $in: studentIds }
                });
                if (rosterCount !== studentIds.length) {
                    return res.status(400).json({ error: 'Marks may only be entered for students in the subject roster' });
                }
            }

            const submittedBy = req.session.userId;
            await Mark.bulkWrite(records.map(record => ({
                updateOne: {
                    filter: {
                        studentId: record.studentId,
                        subjectId: record.subjectId,
                        semester: record.semester.trim(),
                        category: record.category,
                        label: record.label.trim()
                    },
                    update: {
                        $set: {
                            obtained: record.obtained,
                            maximum: record.maximum,
                            published: record.published === true
                        },
                        $setOnInsert: { enteredBy: submittedBy }
                    },
                    upsert: true
                }
            })));
            return res.json({ success: true, saved: records.length });
        } catch (error) {
            console.error('Bulk marks save error:', error);
            return res.status(500).json({ error: 'Unable to save marks right now' });
        }
    });

    router.patch('/:markId', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.markId)) {
            return res.status(400).json({ error: 'Choose a valid mark record' });
        }
        try {
            const mark = await Mark.findById(req.params.markId);
            if (!mark) return res.status(404).json({ error: 'Mark record not found' });
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: String(mark.subjectId)
            });
            if (access.error) return res.status(access.status).json({ error: access.error });

            const { obtained, maximum, published, label } = req.body || {};
            const nextObtained = obtained ?? mark.obtained;
            const nextMaximum = maximum ?? mark.maximum;
            if (obtained !== undefined && (!Number.isFinite(obtained) || obtained < 0)) {
                return res.status(400).json({ error: 'Obtained marks must be between zero and the maximum' });
            }
            if (maximum !== undefined && (!Number.isFinite(maximum) || maximum <= 0)) {
                return res.status(400).json({ error: 'Maximum marks must be positive and at least the obtained marks' });
            }
            if (nextObtained > nextMaximum) {
                return res.status(400).json({ error: 'Obtained marks cannot exceed the maximum marks' });
            }
            if (published !== undefined && typeof published !== 'boolean') {
                return res.status(400).json({ error: 'Published must be true or false' });
            }
            if (label !== undefined && (typeof label !== 'string' || !label.trim() || label.trim().length > 100)) {
                return res.status(400).json({ error: 'Enter a valid mark label' });
            }

            if (obtained !== undefined) mark.obtained = obtained;
            if (maximum !== undefined) mark.maximum = maximum;
            if (published !== undefined) mark.published = published;
            if (label !== undefined) mark.label = label.trim();
            await mark.save();
            return res.json(mark);
        } catch (error) {
            console.error('Mark update error:', error);
            return res.status(500).json({ error: 'Unable to update this mark right now' });
        }
    });

    router.get('/grading-schemes', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId).select('role department');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const filter = (user.role || 'student') === 'admin'
                ? {}
                : { active: true, department: { $in: ['', user.department] } };
            return res.json(await GradingScheme.find(filter).sort({ department: 1, name: 1 }));
        } catch (error) {
            console.error('Grading scheme list error:', error);
            return res.status(500).json({ error: 'Unable to load grading rules right now' });
        }
    });

    router.post('/grading-schemes', requireAdmin, async (req, res) => {
        const { name, department = '', grades, active = true } = req.body || {};
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
            typeof department !== 'string' || department.trim().length > 100 ||
            typeof active !== 'boolean' || !Array.isArray(grades) || !grades.length || grades.length > 20 ||
            grades.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
            return res.status(400).json({ error: 'Provide a name and a valid configurable grade scale' });
        }
        const normalizedGrades = grades.map(item => ({
            grade: typeof item.grade === 'string' ? item.grade.trim() : '',
            minimumPercentage: item.minimumPercentage,
            gradePoints: item.gradePoints
        }));
        if (normalizedGrades.some(item =>
            !item.grade || item.grade.length > 10 ||
            !Number.isFinite(item.minimumPercentage) ||
            item.minimumPercentage < 0 || item.minimumPercentage > 100 ||
            !Number.isFinite(item.gradePoints) || item.gradePoints < 0 || item.gradePoints > 10
        ) ||
            new Set(normalizedGrades.map(item => item.grade)).size !== normalizedGrades.length ||
            new Set(normalizedGrades.map(item => item.minimumPercentage)).size !== normalizedGrades.length) {
            return res.status(400).json({ error: 'Grade labels, thresholds and points must be unique and within valid ranges' });
        }

        try {
            const cleanDepartment = department.trim();
            const cleanName = name.trim();
            const existing = await GradingScheme.findOne({
                department: cleanDepartment,
                name: cleanName
            });
            if (active) {
                await GradingScheme.updateMany(
                    {
                        department: cleanDepartment,
                        active: true,
                        ...(existing ? { _id: { $ne: existing._id } } : {})
                    },
                    { $set: { active: false } }
                );
            }
            const scheme = existing || new GradingScheme({
                name: cleanName,
                department: cleanDepartment
            });
            scheme.grades = normalizedGrades;
            scheme.active = active;
            await scheme.save();
            return res.status(existing ? 200 : 201).json(scheme);
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ error: 'Another active grading scale was saved at the same time; reload and retry' });
            }
            console.error('Grading scheme create error:', error);
            return res.status(500).json({ error: 'Unable to save the grading scale right now' });
        }
    });

    return router;
}

module.exports = { createMarksRouter, calculateGrade, validateMark };
