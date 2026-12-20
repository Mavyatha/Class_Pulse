process.env.NODE_ENV = 'test';

const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { app, User, Timetable, Setting } = require('../../server');

const { assertTestDatabaseUri } = require('../../services/demoDatabase');
const TEST_DB = process.env.MONGODB_TEST_URI;
const stamp = `${Date.now()}${crypto.randomBytes(3).toString('hex')}`;
const student = {
    name: 'classPulse Integration',
    rollNumber: `CPI${stamp.slice(-12)}`,
    email: `classpulse.integration.${stamp}@example.invalid`,
    password: 'Test@1234',
    year: '3',
    semester: '5',
    department: 'Computer Science'
};

describe('production Express API with MongoDB', () => {
    let userId;

    beforeAll(async () => {
        assertTestDatabaseUri(TEST_DB, process.env.MONGODB_URI);
        await mongoose.connect(TEST_DB);
    });

    afterAll(async () => {
        if (userId) {
            await Timetable.deleteMany({ userId });
            await Setting.deleteOne({ userId });
            await User.deleteOne({ _id: userId });
        }
        await mongoose.disconnect();
    });

    test('registers, authenticates, updates data, invalidates reset sessions, and deletes only its test account', async () => {
        const agent = request.agent(app);
        const anonymous = await request(app).get('/api/profile');
        expect(anonymous.status).toBe(401);
        expect((await request(app).get('/api/timetable')).status).toBe(401);
        expect((await request(app).get('/api/settings')).status).toBe(401);
        expect((await request(app).get('/api/portal/attendance/summary')).status).toBe(401);
        expect((await request(app).get('/api/portal/marks/summary')).status).toBe(401);
        expect((await request(app).get('/api/portal/users')).status).toBe(401);
        expect((await request(app).get('/test-email')).status).toBe(401);
        expect((await request(app).get('/api/health')).status).toBe(200);
        expect((await request(app).get('/api/not-a-real-route')).status).toBe(404);

        const registration = await request(app).post('/api/register').send(student);
        expect(registration.status).toBe(201);
        expect((await request(app).post('/api/register').send(student)).status).toBe(409);
        const user = await User.findOne({ email: student.email });
        expect(user).not.toBeNull();
        userId = user._id;
        expect(user.role).toBe('student');
        expect(user.password).not.toBe(student.password);
        expect(await bcrypt.compare(student.password, user.password)).toBe(true);

        const login = await agent.post('/api/login').send({
            username: student.email,
            password: student.password
        });
        expect(login.status).toBe(200);
        expect(login.body.user.password).toBeUndefined();
        expect((await agent.get('/api/profile')).status).toBe(200);
        expect((await agent.get('/api/portal/users')).status).toBe(403);
        expect((await agent.get('/api/portal/subjects')).body).toEqual([]);
        const attendanceSummary = await agent.get('/api/portal/attendance/summary');
        expect(attendanceSummary.status).toBe(200);
        expect(attendanceSummary.body.overall.conducted).toBe(0);
        const marksSummary = await agent.get('/api/portal/marks/summary');
        expect(marksSummary.status).toBe(200);
        expect(marksSummary.body.cgpa).toBeNull();

        const timetable = await agent.post('/api/timetable').send({
            day: 'Monday',
            slots: [{
                startTime: '09:00',
                endTime: '09:50',
                subject: 'Integration Systems',
                faculty: 'Test Faculty',
                building: 'Test Building',
                roomNo: 'T-101'
            }]
        });
        expect(timetable.status).toBe(200);
        expect((await agent.get('/api/timetable')).body[0].slots).toHaveLength(1);

        const invalidTimetable = await agent.post('/api/timetable').send({
            day: 'Monday',
            slots: [
                { startTime: '09:00', endTime: '10:00', subject: 'One' },
                { startTime: '09:30', endTime: '10:30', subject: 'Overlap' }
            ]
        });
        expect(invalidTimetable.status).toBe(400);

        const settingsUpdate = await agent.post('/api/settings').send({
            emailEnabled: false,
            reminderTime: 15,
            activeDays: { monday: true, sunday: false }
        });
        expect(settingsUpdate.status).toBe(200);
        const settings = await agent.get('/api/settings');
        expect(settings.body.emailEnabled).toBe(false);
        expect(settings.body.reminderTime).toBe(15);
        expect(settings.body.activeDays.monday).toBe(true);

        const profileUpdate = await agent.patch('/api/profile').send({
            name: 'classPulse Integration Updated'
        });
        expect(profileUpdate.status).toBe(200);
        expect(profileUpdate.body.user.name).toBe('classPulse Integration Updated');

        const unknownReset = await request(app)
            .post('/api/forgot-password')
            .send({ email: `unknown.${stamp}@example.invalid` });
        expect(unknownReset.status).toBe(200);

        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetUser = await User.findById(userId);
        resetUser.passwordResetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
        resetUser.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
        await resetUser.save();

        const newPassword = 'NewTest@5678';
        const reset = await request(app).post('/api/reset-password').send({
            token: resetToken,
            password: newPassword
        });
        expect(reset.status).toBe(200);
        expect((await agent.get('/api/profile')).status).toBe(401);
        expect((await request(app).post('/api/reset-password').send({
            token: resetToken,
            password: 'AnotherTest@123'
        })).status).toBe(400);
        const expiredToken = crypto.randomBytes(32).toString('hex');
        const expiredUser = await User.findById(userId);
        expiredUser.passwordResetTokenHash = crypto.createHash('sha256').update(expiredToken).digest('hex');
        expiredUser.passwordResetExpires = new Date(Date.now() - 1000);
        await expiredUser.save();
        expect((await request(app).post('/api/reset-password').send({
            token: expiredToken,
            password: 'ExpiredTest@123'
        })).status).toBe(400);
        expect((await request(app).post('/api/login').send({
            username: student.email,
            password: student.password
        })).status).toBe(401);

        const freshAgent = request.agent(app);
        expect((await freshAgent.post('/api/login').send({
            username: student.rollNumber,
            password: newPassword
        })).status).toBe(200);
        expect((await freshAgent.get('/api/profile')).status).toBe(200);
        expect((await freshAgent.post('/api/logout')).status).toBe(200);
        expect((await freshAgent.get('/api/profile')).status).toBe(401);

        const legacyLogoutAgent = request.agent(app);
        expect((await legacyLogoutAgent.post('/api/login').send({
            username: student.email,
            password: newPassword
        })).status).toBe(200);
        expect((await legacyLogoutAgent.get('/logout')).status).toBe(302);
        expect((await legacyLogoutAgent.get('/api/profile')).status).toBe(401);

        const deleteAgent = request.agent(app);
        expect((await deleteAgent.post('/api/login').send({
            username: student.email,
            password: newPassword
        })).status).toBe(200);
        expect((await deleteAgent.delete('/api/delete-account')).status).toBe(200);
        expect(await User.findById(userId)).toBeNull();
        expect(await Timetable.countDocuments({ userId })).toBe(0);
        expect(await Setting.countDocuments({ userId })).toBe(0);
        userId = null;
    }, 60_000);
});
