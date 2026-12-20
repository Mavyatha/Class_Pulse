process.env.NODE_ENV = 'test';

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const request = require('supertest');
const { assertTestDatabaseUri } = require('../../services/demoDatabase');
const models = require('../../server');

const { app, User } = models;
const TEST_DB = process.env.MONGODB_TEST_URI;
jest.setTimeout(60000);
const stamp = `${Date.now()}${Math.random().toString(16).slice(2, 7)}`;
const password = 'Test@1234';
const DEPT = `WF Engineering ${stamp}`;
const cohort = { year: '2', semester: '4' };

const accountSpecs = {
    admin: { role: 'admin', department: DEPT },
    faculty: { role: 'faculty', department: DEPT },
    outsiderFaculty: { role: 'faculty', department: DEPT },
    student: { role: 'student', department: DEPT, ...cohort },
    otherStudent: { role: 'student', department: `Other ${stamp}`, ...cohort }
};

describe('role-based workflows (admin, faculty, student) with MongoDB', () => {
    const users = {};
    const agents = {};
    const created = { subjectIds: [], departmentIds: [], sectionIds: [], assignmentIds: [], feeIds: [] };
    let subjectId;
    let assignmentId;
    let submissionId;
    let feeId;
    let paymentId;

    const login = async (key) => {
        const agent = request.agent(app);
        const response = await agent.post('/api/login').send({ username: users[key].email, password });
        expect(response.status).toBe(200);
        agents[key] = agent;
    };

    beforeAll(async () => {
        assertTestDatabaseUri(TEST_DB, process.env.MONGODB_URI);
        await mongoose.connect(TEST_DB);
        const hash = await bcrypt.hash(password, 10);
        for (const [key, spec] of Object.entries(accountSpecs)) {
            users[key] = await User.create({
                name: `WF ${key}`,
                rollNumber: `WF${key.toUpperCase()}${stamp}`,
                email: `wf.${key}.${stamp}@example.invalid`,
                password: hash,
                year: spec.year || '2',
                semester: spec.semester || '4',
                ...spec
            });
        }
        for (const key of Object.keys(accountSpecs)) await login(key);
    });

    afterAll(async () => {
        const ids = Object.values(users).map((user) => user._id);
        const db = mongoose.connection.db;
        await db.collection('classpulse_files.files').find({ 'metadata.ownerId': { $in: ids.map(String) } })
            .toArray().then(async (files) => {
                const fileIds = files.map((file) => file._id);
                await db.collection('classpulse_files.chunks').deleteMany({ files_id: { $in: fileIds } });
                await db.collection('classpulse_files.files').deleteMany({ _id: { $in: fileIds } });
            });
        await models.Submission.deleteMany({ studentId: { $in: ids } });
        await models.Assignment.deleteMany({ _id: { $in: created.assignmentIds } });
        await models.Payment.deleteMany({ studentId: { $in: ids } });
        await models.Fee.deleteMany({ studentId: { $in: ids } });
        await models.Mark.deleteMany({ studentId: { $in: ids } });
        await models.Attendance.deleteMany({ studentId: { $in: ids } });
        await models.Notification.deleteMany({ userId: { $in: ids } });
        await models.Announcement.deleteMany({ publishedBy: { $in: ids } });
        await models.Subject.deleteMany({ _id: { $in: created.subjectIds } });
        await models.Section.deleteMany({ _id: { $in: created.sectionIds } });
        await models.Department.deleteMany({ _id: { $in: created.departmentIds } });
        await models.FacultyProfile.deleteMany({ userId: { $in: ids } });
        await User.deleteMany({ _id: { $in: ids } });
        await mongoose.disconnect();
    });

    describe('authentication and authorization', () => {
        test('anonymous requests are rejected', async () => {
            for (const path of ['/api/portal/departments', '/api/portal/users', '/api/portal/fees',
                '/api/portal/assignments', '/api/portal/announcements', '/api/clubs/managed']) {
                expect((await request(app).get(path)).status).toBe(401);
            }
        });

        test('non-admins cannot use admin APIs', async () => {
            const body = { name: 'X', code: 'XX' };
            expect((await agents.student.post('/api/portal/departments').send(body)).status).toBe(403);
            expect((await agents.faculty.post('/api/portal/departments').send(body)).status).toBe(403);
            expect((await agents.student.get('/api/portal/users')).status).toBe(403);
            expect((await agents.faculty.patch(`/api/portal/users/${users.student._id}/role`).send({ role: 'admin' })).status).toBe(403);
            expect((await agents.faculty.post('/api/portal/fees').send({})).status).toBe(403);
        });

        test('login is case-insensitive and duplicate emails differing by case are rejected', async () => {
            const upper = await request(app).post('/api/login')
                .send({ username: users.student.email.toUpperCase(), password });
            expect(upper.status).toBe(200);
            const duplicate = await request(app).post('/api/register').send({
                name: 'Dup', rollNumber: `DUP${stamp}`, email: users.student.email.toUpperCase(),
                password, year: '2', semester: '4', department: DEPT
            });
            expect(duplicate.status).toBe(409);
        });

        test('repeated failed logins are throttled with 429 and Retry-After', async () => {
            const username = `nobody.${stamp}@example.invalid`;
            let last;
            for (let i = 0; i < 11; i += 1) {
                last = await request(app).post('/api/login').send({ username, password: 'Wrong@123' });
                if (i < 10) expect(last.status).toBe(401);
            }
            expect(last.status).toBe(429);
            expect(last.headers['retry-after']).toBeTruthy();
        });

        test('responses carry security headers and hide x-powered-by', async () => {
            const response = await request(app).get('/api/health');
            expect(response.headers['x-content-type-options']).toBe('nosniff');
            expect(response.headers['x-frame-options']).toBe('DENY');
            expect(response.headers['x-powered-by']).toBeUndefined();
        });

        test('session cookie is HttpOnly and SameSite=Lax', async () => {
            const response = await request(app).post('/api/login')
                .send({ username: users.outsiderFaculty.email, password });
            const cookie = response.headers['set-cookie'].join(';');
            expect(cookie).toMatch(/HttpOnly/i);
            expect(cookie).toMatch(/SameSite=Lax/i);
        });
    });

    describe('admin workflow: academic structure', () => {
        test('creates department, section and subject; validates input; rejects duplicates', async () => {
            expect((await agents.admin.post('/api/portal/departments').send({ name: '', code: 'x' })).status).toBe(400);
            const dept = await agents.admin.post('/api/portal/departments')
                .send({ name: DEPT, code: `WF${stamp.slice(-8)}` });
            expect(dept.status).toBe(201);
            created.departmentIds.push(dept.body._id);
            expect((await agents.admin.post('/api/portal/departments')
                .send({ name: DEPT, code: `WF${stamp.slice(-8)}` })).status).toBe(409);

            expect((await agents.admin.post('/api/portal/sections')
                .send({ departmentId: 'not-an-id', name: 'A', ...cohort })).status).toBe(400);
            const section = await agents.admin.post('/api/portal/sections')
                .send({ departmentId: dept.body._id, name: `S${stamp.slice(-4)}`, ...cohort });
            expect(section.status).toBe(201);
            created.sectionIds.push(section.body._id);

            const badSubject = await agents.admin.post('/api/portal/subjects')
                .send({ code: 'C1', name: 'N', department: DEPT, facultyIds: [String(users.student._id)] });
            expect(badSubject.status).toBe(400); // students cannot be assigned as faculty
            const subject = await agents.admin.post('/api/portal/subjects').send({
                code: `WF${stamp.slice(-6)}`, name: 'Workflow Testing', department: DEPT, ...cohort,
                credits: 4, facultyIds: [String(users.faculty._id)]
            });
            expect(subject.status).toBe(201);
            subjectId = subject.body._id;
            created.subjectIds.push(subjectId);
        });

        test('role change validates input', async () => {
            expect((await agents.admin.patch(`/api/portal/users/${users.student._id}/role`).send({ role: 'root' })).status).toBe(400);
            expect((await agents.admin.patch('/api/portal/users/not-an-id/role').send({ role: 'student' })).status).toBe(400);
        });
    });

    describe('faculty workflow: attendance, marks, assignments, announcements', () => {
        test('roster contains only the subject cohort and is limited to assigned faculty', async () => {
            const roster = await agents.faculty.get(`/api/portal/attendance/roster/${subjectId}`);
            expect(roster.status).toBe(200);
            const rollNumbers = roster.body.map((student) => student.rollNumber);
            expect(rollNumbers).toContain(users.student.rollNumber);
            expect(rollNumbers).not.toContain(users.otherStudent.rollNumber);
            expect((await agents.outsiderFaculty.get(`/api/portal/attendance/roster/${subjectId}`)).status).toBe(403);
            expect((await agents.student.get(`/api/portal/attendance/roster/${subjectId}`)).status).toBe(403);
        });

        test('faculty marks attendance; validation and roster rules are enforced; student sees summary', async () => {
            const record = { studentId: String(users.student._id), status: 'present' };
            expect((await agents.faculty.post('/api/portal/attendance/sessions')
                .send({ subjectId, date: '2026-13-45', records: [record] })).status).toBe(400);
            expect((await agents.faculty.post('/api/portal/attendance/sessions')
                .send({ subjectId, date: '2026-12-01', records: [{ ...record, status: 'maybe' }] })).status).toBe(400);
            expect((await agents.faculty.post('/api/portal/attendance/sessions').send({
                subjectId, date: '2026-12-01',
                records: [{ studentId: String(users.otherStudent._id), status: 'present' }]
            })).status).toBe(400);
            expect((await agents.outsiderFaculty.post('/api/portal/attendance/sessions')
                .send({ subjectId, date: '2026-12-01', records: [record] })).status).toBe(403);
            const saved = await agents.faculty.post('/api/portal/attendance/sessions')
                .send({ subjectId, date: '2026-12-01', records: [record] });
            expect(saved.status).toBe(200);
            expect(saved.body.saved).toBe(1);
            const summary = await agents.student.get('/api/portal/attendance/summary');
            expect(summary.status).toBe(200);
            expect(JSON.stringify(summary.body)).toContain('Workflow Testing');
        });

        test('faculty enters marks with validation; student sees only published marks', async () => {
            const base = { studentId: String(users.student._id), subjectId, semester: '4', category: 'quiz', maximum: 20 };
            expect((await agents.faculty.post('/api/portal/marks/bulk')
                .send({ records: [{ ...base, label: 'Quiz 1', obtained: 25 }] })).status).toBe(400);
            expect((await agents.student.post('/api/portal/marks/bulk')
                .send({ records: [{ ...base, label: 'Quiz 1', obtained: 15 }] })).status).toBe(403);
            const draft = await agents.faculty.post('/api/portal/marks/bulk')
                .send({ records: [{ ...base, label: 'Quiz 1', obtained: 15, published: false }] });
            expect(draft.status).toBe(200);
            const hidden = await agents.student.get('/api/portal/marks/summary');
            expect(hidden.status).toBe(200);
            expect(JSON.stringify(hidden.body)).not.toContain('Quiz 1');
            const mark = await models.Mark.findOne({ studentId: users.student._id, label: 'Quiz 1' });
            const published = await agents.faculty.patch(`/api/portal/marks/${mark._id}`).send({ published: true });
            expect(published.status).toBe(200);
            const visible = await agents.student.get('/api/portal/marks/summary');
            expect(JSON.stringify(visible.body)).toContain('Quiz 1');
        });

        test('assignment lifecycle: create, submit file, evaluate, and file-type/cohort rules', async () => {
            const due = new Date(Date.now() + 7 * 86400000).toISOString();
            expect((await agents.faculty.post('/api/portal/assignments')
                .send({ subjectId, title: '', description: 'd', dueAt: due, maximumMarks: 10 })).status).toBe(400);
            expect((await agents.student.post('/api/portal/assignments')
                .send({ subjectId, title: 'T', description: 'd', dueAt: due, maximumMarks: 10 })).status).toBe(403);
            const assignment = await agents.faculty.post('/api/portal/assignments')
                .send({ subjectId, title: 'Workflow Assignment', description: 'Write a test plan', dueAt: due, maximumMarks: 10 });
            expect(assignment.status).toBe(201);
            assignmentId = assignment.body._id;
            created.assignmentIds.push(assignmentId);

            const listed = await agents.student.get('/api/portal/assignments');
            expect(listed.status).toBe(200);
            expect(JSON.stringify(listed.body)).toContain('Workflow Assignment');

            const put = (agent, name, body) => agent.put(`/api/portal/assignments/${assignmentId}/submission`)
                .set('Content-Type', 'application/octet-stream').set('x-file-name', name).send(body);
            expect((await put(agents.student, 'malware.exe', Buffer.from('MZ'))).status).toBe(400);
            expect((await put(agents.otherStudent, 'answer.txt', Buffer.from('hello'))).status).toBe(403);
            expect((await put(agents.faculty, 'answer.txt', Buffer.from('hello'))).status).toBe(403);
            const submit = await put(agents.student, 'answer.txt', Buffer.from('My test plan'));
            expect([200, 201]).toContain(submit.status);

            const submissions = await agents.faculty.get(`/api/portal/assignments/${assignmentId}/submissions`);
            expect(submissions.status).toBe(200);
            expect(submissions.body).toHaveLength(1);
            submissionId = submissions.body[0]._id;
            expect((await agents.outsiderFaculty.get(`/api/portal/assignments/${assignmentId}/submissions`)).status).toBe(403);

            const evaluate = (marks) => agents.faculty.patch(`/api/portal/assignments/submissions/${submissionId}/evaluation`)
                .send({ marks, feedback: 'Good' });
            expect((await evaluate(11)).status).toBe(400);
            const graded = await evaluate(8);
            expect(graded.status).toBe(200);
            expect(graded.body.marks).toBe(8);
        });

        test('announcements: faculty limited to assigned subjects; students read but cannot post', async () => {
            const announce = (agent, body) => agent.post('/api/portal/announcements').send(body);
            expect((await announce(agents.student, { title: 'T', body: 'B', audience: 'all' })).status).toBe(403);
            expect((await announce(agents.faculty, { title: 'T', body: 'B', audience: 'all' })).status).toBe(403);
            expect((await announce(agents.outsiderFaculty, { title: 'T', body: 'B', audience: 'subject', subjectId })).status).toBe(404);
            const created1 = await announce(agents.faculty, { title: 'Workflow notice', body: 'Class moved', audience: 'subject', subjectId });
            expect(created1.status).toBe(201);
            const feed = await agents.student.get('/api/portal/announcements');
            expect(feed.status).toBe(200);
            expect(JSON.stringify(feed.body)).toContain('Workflow notice');
        });
    });

    describe('fees workflow (uses MongoDB transactions)', () => {
        test('admin creates fee, student records payment, admin verifies, rules enforced', async () => {
            const bad = await agents.admin.post('/api/portal/fees')
                .send({ studentId: String(users.student._id), semester: '4', currency: 'inr', items: [], dueAt: new Date().toISOString() });
            expect(bad.status).toBe(400);
            const fee = await agents.admin.post('/api/portal/fees').send({
                studentId: String(users.student._id), semester: '4', currency: 'INR',
                items: [{ description: 'Tuition', amount: 1000 }], dueAt: new Date(Date.now() + 86400000).toISOString()
            });
            expect(fee.status).toBe(201);
            feeId = fee.body._id || fee.body.id;
            created.feeIds.push(feeId);

            expect((await agents.student.post(`/api/portal/fees/${feeId}/payments`).send({ amount: 5000 })).status).toBe(409);
            expect((await agents.student.post(`/api/portal/fees/${feeId}/payments`).send({ amount: -5 })).status).toBe(400);
            expect((await agents.otherStudent.post(`/api/portal/fees/${feeId}/payments`).send({ amount: 100 })).status).toBe(404);
            const payment = await agents.student.post(`/api/portal/fees/${feeId}/payments`).send({ amount: 400, reference: 'UTR123' });
            expect(payment.status).toBe(201);
            paymentId = payment.body._id;

            expect((await agents.student.patch(`/api/portal/fees/payments/${paymentId}`).send({ status: 'verified' })).status).toBe(403);
            const verified = await agents.admin.patch(`/api/portal/fees/payments/${paymentId}`).send({ status: 'verified', note: 'ok' });
            expect(verified.status).toBe(200);
            expect((await agents.admin.patch(`/api/portal/fees/payments/${paymentId}`).send({ status: 'verified' })).status).toBe(409);
            const updated = await models.Fee.findById(feeId);
            expect(updated.paidAmount).toBe(400);
            const studentView = await agents.student.get('/api/portal/fees');
            expect(studentView.status).toBe(200);
        });
    });
});
