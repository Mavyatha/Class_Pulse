const express = require('express');
const mongoose = require('mongoose');
const {
    Assignment,
    Submission,
    Subject
} = require('../models/portal');
const { findManageableSubject, studentRosterFilter } = require('../services/portalAccess');
const {
    MAX_UPLOAD_BYTES,
    deleteFile,
    findFile,
    getGridFsBucket,
    storeFile,
    validateUpload,
    UploadValidationError
} = require('../services/fileStorage');

function isValidAssignment(body) {
    const dueAt = typeof body.dueAt === 'string' ? new Date(body.dueAt) : new Date(NaN);
    return typeof body.title === 'string' && body.title.trim().length > 0 &&
        body.title.trim().length <= 160 &&
        typeof body.description === 'string' && body.description.trim().length > 0 &&
        body.description.trim().length <= 10000 &&
        (body.instructions === undefined ||
            (typeof body.instructions === 'string' && body.instructions.length <= 10000)) &&
        !Number.isNaN(dueAt.getTime()) &&
        Number.isFinite(body.maximumMarks) && body.maximumMarks > 0 &&
        (body.allowResubmission === undefined || typeof body.allowResubmission === 'boolean') &&
        (body.published === undefined || typeof body.published === 'boolean');
}

function createAssignmentsRouter({ User, requireLogin }) {
    const router = express.Router();
    router.use(requireLogin);

    router.get('/', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId)
                .select('role department year semester section');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const role = user.role || 'student';
            let subjectFilter = {};
            if (role === 'faculty') {
                subjectFilter.facultyIds = user._id;
            } else if (role === 'student') {
                subjectFilter = {
                    active: true,
                    department: user.department,
                    year: { $in: ['', user.year] },
                    semester: { $in: ['', user.semester] },
                    section: { $in: ['', user.section || ''] }
                };
            } else if (req.query.subjectId) {
                if (!mongoose.isValidObjectId(req.query.subjectId)) {
                    return res.status(400).json({ error: 'Choose a valid subject' });
                }
                subjectFilter._id = req.query.subjectId;
            }
            const subjectIds = await Subject.find(subjectFilter).distinct('_id');
            const filter = { subjectId: { $in: subjectIds } };
            if (role === 'student') filter.published = true;
            const assignments = await Assignment.find(filter)
                .populate('subjectId', 'code name department year semester section')
                .populate('createdBy', 'name')
                .sort({ dueAt: 1 })
                .limit(1000);
            if (role === 'student' && assignments.length) {
                const submissions = await Submission.find({
                    assignmentId: { $in: assignments.map(assignment => assignment._id) },
                    studentId: user._id
                }).select('assignmentId submittedAt version marks feedback evaluatedAt fileId');
                const byAssignment = new Map(submissions.map(submission => [
                    String(submission.assignmentId),
                    submission
                ]));
                return res.json(assignments.map(assignment => ({
                    ...assignment.toObject(),
                    submission: byAssignment.get(String(assignment._id)) || null
                })));
            }
            if (role === 'admin' || role === 'faculty') {
                const counts = await Submission.aggregate([
                    { $match: { assignmentId: { $in: assignments.map(assignment => assignment._id) } } },
                    { $group: { _id: '$assignmentId', count: { $sum: 1 } } }
                ]);
                const countMap = new Map(counts.map(item => [String(item._id), item.count]));
                const rosterSizes = await Promise.all(assignments.map(assignment =>
                    User.countDocuments(studentRosterFilter(assignment.subjectId))
                ));
                return res.json(assignments.map((assignment, index) => {
                    const submissionCount = countMap.get(String(assignment._id)) || 0;
                    return {
                        ...assignment.toObject(),
                        submissionCount,
                        pendingCount: Math.max(0, rosterSizes[index] - submissionCount)
                    };
                }));
            }
            return res.json(assignments);
        } catch (error) {
            console.error('Assignment list error:', error);
            return res.status(500).json({ error: 'Unable to load assignments right now' });
        }
    });

    router.post('/', async (req, res) => {
        const body = req.body || {};
        if (!mongoose.isValidObjectId(body.subjectId) || !isValidAssignment(body)) {
            return res.status(400).json({ error: 'Provide a subject, title, description, deadline, and valid maximum marks' });
        }
        try {
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: body.subjectId
            });
            if (access.error) return res.status(access.status).json({ error: access.error });
            const assignment = await Assignment.create({
                subjectId: access.subject._id,
                createdBy: req.session.userId,
                title: body.title.trim(),
                description: body.description.trim(),
                instructions: typeof body.instructions === 'string' ? body.instructions.trim() : '',
                dueAt: new Date(body.dueAt),
                allowResubmission: body.allowResubmission === true,
                maximumMarks: body.maximumMarks,
                published: body.published !== false
            });
            return res.status(201).json(assignment);
        } catch (error) {
            console.error('Assignment creation error:', error);
            return res.status(500).json({ error: 'Unable to create the assignment right now' });
        }
    });

    router.patch('/:assignmentId', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.assignmentId)) {
            return res.status(400).json({ error: 'Choose a valid assignment' });
        }
        try {
            const assignment = await Assignment.findById(req.params.assignmentId);
            if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: String(assignment.subjectId)
            });
            if (access.error) return res.status(access.status).json({ error: access.error });

            const body = req.body || {};
            const updates = {};
            if (body.title !== undefined) updates.title = body.title;
            if (body.description !== undefined) updates.description = body.description;
            if (body.instructions !== undefined) updates.instructions = body.instructions;
            if (body.dueAt !== undefined) updates.dueAt = body.dueAt;
            if (body.maximumMarks !== undefined) updates.maximumMarks = body.maximumMarks;
            if (body.allowResubmission !== undefined) updates.allowResubmission = body.allowResubmission;
            if (body.published !== undefined) updates.published = body.published;
            if (!Object.keys(updates).length || !isValidAssignment({
                title: updates.title ?? assignment.title,
                description: updates.description ?? assignment.description,
                instructions: updates.instructions ?? assignment.instructions,
                dueAt: updates.dueAt ?? assignment.dueAt.toISOString(),
                maximumMarks: updates.maximumMarks ?? assignment.maximumMarks,
                allowResubmission: updates.allowResubmission ?? assignment.allowResubmission,
                published: updates.published ?? assignment.published
            })) {
                return res.status(400).json({ error: 'Provide valid assignment fields to update' });
            }
            for (const field of ['title', 'description', 'instructions']) {
                if (typeof updates[field] === 'string') updates[field] = updates[field].trim();
            }
            if (updates.dueAt !== undefined) updates.dueAt = new Date(updates.dueAt);
            const updated = await Assignment.findByIdAndUpdate(
                assignment._id,
                { $set: updates },
                { returnDocument: 'after', runValidators: true }
            );
            return res.json(updated);
        } catch (error) {
            console.error('Assignment update error:', error);
            return res.status(500).json({ error: 'Unable to update the assignment right now' });
        }
    });

    router.put(
        '/:assignmentId/references',
        express.raw({ type: 'application/octet-stream', limit: MAX_UPLOAD_BYTES }),
        async (req, res) => {
            if (!mongoose.isValidObjectId(req.params.assignmentId)) {
                return res.status(400).json({ error: 'Choose a valid assignment' });
            }
            let fileId;
            let attached = false;
            try {
                const assignment = await Assignment.findById(req.params.assignmentId);
                if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
                const access = await findManageableSubject({
                    User,
                    Subject,
                    userId: req.session.userId,
                    subjectId: String(assignment.subjectId)
                });
                if (access.error) return res.status(access.status).json({ error: access.error });
                if (assignment.referenceFileIds.length >= 10) {
                    return res.status(409).json({ error: 'An assignment can have at most 10 reference files' });
                }
                const upload = validateUpload(req.body, req.get('x-file-name'), 'assignment');
                fileId = await storeFile(req.body, upload.filename, upload.contentType, {
                    ownerId: String(req.session.userId),
                    purpose: 'assignment',
                    subjectId: String(assignment.subjectId),
                    assignmentId: String(assignment._id)
                });
                assignment.referenceFileIds.push(fileId);
                await assignment.save();
                attached = true;
                return res.status(201).json({ success: true, fileId: String(fileId) });
            } catch (error) {
                if (fileId && !attached) {
                    try {
                        await deleteFile(fileId);
                    } catch (cleanupError) {
                        console.error('Reference file cleanup error:', cleanupError);
                    }
                }
                if (error instanceof UploadValidationError) {
                    return res.status(400).json({ error: error.message });
                }
                console.error('Assignment reference upload error:', error);
                return res.status(500).json({ error: 'Unable to upload the reference file right now' });
            }
        }
    );

    router.get('/:assignmentId/references/:fileId', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.assignmentId) ||
            !mongoose.isValidObjectId(req.params.fileId)) {
            return res.status(400).json({ error: 'Choose a valid assignment file' });
        }
        try {
            const assignment = await Assignment.findOne({
                _id: req.params.assignmentId,
                referenceFileIds: req.params.fileId
            });
            if (!assignment) return res.status(404).json({ error: 'Reference file not found' });
            const user = await User.findById(req.session.userId)
                .select('role department year semester section');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const role = user.role || 'student';
            if (role === 'student') {
                const cohortSubject = await Subject.findById(assignment.subjectId);
                if (!cohortSubject ||
                    user.department !== cohortSubject.department ||
                    (cohortSubject.year && user.year !== cohortSubject.year) ||
                    (cohortSubject.semester && user.semester !== cohortSubject.semester) ||
                    (cohortSubject.section && user.section !== cohortSubject.section) ||
                    !assignment.published) {
                    return res.status(403).json({ error: 'You do not have permission to access this reference file' });
                }
            } else if (role === 'faculty') {
                const access = await findManageableSubject({
                    User,
                    Subject,
                    userId: user._id,
                    subjectId: String(assignment.subjectId)
                });
                if (access.error) return res.status(access.status).json({ error: access.error });
            } else if (role !== 'admin') {
                return res.status(403).json({ error: 'You do not have permission to access this reference file' });
            }
            return await streamFile(req.params.fileId, res);
        } catch (error) {
            console.error('Assignment reference download error:', error);
            return res.status(500).json({ error: 'Unable to download the reference file right now' });
        }
    });

    router.put(
        '/:assignmentId/submission',
        express.raw({ type: 'application/octet-stream', limit: MAX_UPLOAD_BYTES }),
        async (req, res) => {
            if (!mongoose.isValidObjectId(req.params.assignmentId)) {
                return res.status(400).json({ error: 'Choose a valid assignment' });
            }
            let fileId;
            let attached = false;
            try {
                const student = await User.findById(req.session.userId)
                    .select('role department year semester section');
                if (!student) return res.status(401).json({ error: 'Please login first' });
                if ((student.role || 'student') !== 'student') {
                    return res.status(403).json({ error: 'Only students can submit this assignment' });
                }
                const assignment = await Assignment.findOne({
                    _id: req.params.assignmentId,
                    published: true
                });
                if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
                const subject = await Subject.findById(assignment.subjectId);
                if (!subject ||
                    student.department !== subject.department ||
                    (subject.year && student.year !== subject.year) ||
                    (subject.semester && student.semester !== subject.semester) ||
                    (subject.section && student.section !== subject.section)) {
                    return res.status(403).json({ error: 'This assignment is not available to your student cohort' });
                }
                const existing = await Submission.findOne({
                    assignmentId: assignment._id,
                    studentId: student._id
                });
                if (existing && !assignment.allowResubmission) {
                    return res.status(409).json({ error: 'Resubmission is not permitted for this assignment' });
                }
                const upload = validateUpload(req.body, req.get('x-file-name'), 'submission');
                fileId = await storeFile(req.body, upload.filename, upload.contentType, {
                    ownerId: String(student._id),
                    purpose: 'submission',
                    subjectId: String(subject._id),
                    assignmentId: String(assignment._id)
                });

                let submission;
                if (existing) {
                    submission = await Submission.findOneAndUpdate(
                        { _id: existing._id, version: existing.version },
                        {
                            $set: {
                                fileId,
                                submittedAt: new Date(),
                                version: existing.version + 1,
                                marks: null,
                                feedback: '',
                                evaluatedBy: null,
                                evaluatedAt: null
                            }
                        },
                        { returnDocument: 'after', runValidators: true }
                    );
                    if (!submission) {
                        await deleteFile(fileId);
                        fileId = null;
                        return res.status(409).json({ error: 'The submission changed; reload and try again' });
                    }
                } else {
                    submission = await Submission.create({
                        assignmentId: assignment._id,
                        studentId: student._id,
                        fileId,
                        version: 1
                    });
                }
                attached = true;
                if (existing?.fileId) {
                    try {
                        await deleteFile(existing.fileId);
                    } catch (cleanupError) {
                        console.error('Previous submission file cleanup error:', cleanupError);
                    }
                }
                return res.json({ success: true, submission });
            } catch (error) {
                if (fileId && !attached) {
                    try {
                        await deleteFile(fileId);
                    } catch (cleanupError) {
                        console.error('Failed submission file cleanup error:', cleanupError);
                    }
                }
                if (error instanceof UploadValidationError) {
                    return res.status(400).json({ error: error.message });
                }
                if (error.code === 11000) {
                    return res.status(409).json({ error: 'A submission already exists; reload and try again' });
                }
                console.error('Assignment submission error:', error);
                return res.status(500).json({ error: 'Unable to submit the assignment right now' });
            }
        }
    );

    router.get('/:assignmentId/submissions', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.assignmentId)) {
            return res.status(400).json({ error: 'Choose a valid assignment' });
        }
        try {
            const assignment = await Assignment.findById(req.params.assignmentId);
            if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: String(assignment.subjectId)
            });
            if (access.error) return res.status(access.status).json({ error: access.error });
            const submissions = await Submission.find({ assignmentId: assignment._id })
                .populate('studentId', 'name rollNumber department year semester section')
                .sort({ submittedAt: -1 })
                .limit(2000);
            return res.json(submissions);
        } catch (error) {
            console.error('Assignment submission report error:', error);
            return res.status(500).json({ error: 'Unable to load submissions right now' });
        }
    });

    router.patch('/submissions/:submissionId/evaluation', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.submissionId)) {
            return res.status(400).json({ error: 'Choose a valid submission' });
        }
        try {
            const submission = await Submission.findById(req.params.submissionId);
            if (!submission) return res.status(404).json({ error: 'Submission not found' });
            const assignment = await Assignment.findById(submission.assignmentId);
            if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
            const access = await findManageableSubject({
                User,
                Subject,
                userId: req.session.userId,
                subjectId: String(assignment.subjectId)
            });
            if (access.error) return res.status(access.status).json({ error: access.error });
            const { marks, feedback = '' } = req.body || {};
            if (!Number.isFinite(marks) || marks < 0 || marks > assignment.maximumMarks ||
                typeof feedback !== 'string' || feedback.trim().length > 5000) {
                return res.status(400).json({ error: 'Enter valid marks and feedback for this submission' });
            }
            submission.marks = marks;
            submission.feedback = feedback.trim();
            submission.evaluatedBy = req.session.userId;
            submission.evaluatedAt = new Date();
            await submission.save();
            return res.json(submission);
        } catch (error) {
            console.error('Assignment evaluation error:', error);
            return res.status(500).json({ error: 'Unable to evaluate this submission right now' });
        }
    });

    router.get('/submissions/:submissionId/file', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.submissionId)) {
            return res.status(400).json({ error: 'Choose a valid submission' });
        }
        try {
            const submission = await Submission.findById(req.params.submissionId);
            if (!submission) return res.status(404).json({ error: 'Submission not found' });
            const user = await User.findById(req.session.userId).select('role');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            if ((user.role || 'student') === 'student') {
                if (String(submission.studentId) !== String(user._id)) {
                    return res.status(403).json({ error: 'You can only download your own submission' });
                }
            } else {
                const assignment = await Assignment.findById(submission.assignmentId);
                if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
                const access = await findManageableSubject({
                    User,
                    Subject,
                    userId: user._id,
                    subjectId: String(assignment.subjectId)
                });
                if (access.error) return res.status(access.status).json({ error: access.error });
            }
            return await streamFile(submission.fileId, res);
        } catch (error) {
            console.error('Submission file download error:', error);
            return res.status(500).json({ error: 'Unable to download the submission right now' });
        }
    });

    router.use((error, req, res, next) => {
        if (error.type === 'entity.too.large') {
            return res.status(413).json({ error: 'File exceeds the upload size limit' });
        }
        return next(error);
    });

    return router;
}

async function streamFile(fileId, res) {
    const file = await findFile(fileId);
    if (!file) return res.status(404).json({ error: 'File not found' });
    res.set({
        'Content-Type': file.contentType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${file.filename}"`,
        'X-Content-Type-Options': 'nosniff'
    });
    const stream = getGridFsBucket().openDownloadStream(file._id);
    stream.on('error', error => {
        console.error('Assignment file stream error:', error);
        if (!res.headersSent) res.status(500).json({ error: 'Unable to download the file right now' });
        else res.destroy(error);
    });
    return stream.pipe(res);
}

module.exports = { createAssignmentsRouter, isValidAssignment };
