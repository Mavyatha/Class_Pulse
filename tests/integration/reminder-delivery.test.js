process.env.NODE_ENV = 'test';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const request = require('supertest');
const { assertTestDatabaseUri } = require('../../services/demoDatabase');
const {
    app,
    User,
    Timetable,
    Setting,
    ReminderDelivery,
    runReminderJob,
    createReminderDeliveryId
} = require('../../server');

const TEST_DB = process.env.MONGODB_TEST_URI;
const EMAIL_CONFIGURED = Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
const stamp = `${Date.now()}${crypto.randomBytes(3).toString('hex')}`;
const [senderName, senderDomain] = (process.env.EMAIL_USER || '').split('@');
const recipientEmail = senderDomain
    ? `${senderName}+classpulse-reminder-${stamp}@${senderDomain}`
    : '';

describe('MongoDB-backed reminder delivery', () => {
    let userId;
    let deliveryId;

    beforeAll(async () => {
        assertTestDatabaseUri(TEST_DB, process.env.MONGODB_URI);
        if (!EMAIL_CONFIGURED) {
            throw new Error('EMAIL_USER and EMAIL_PASS are required for reminder delivery integration tests');
        }
        await mongoose.connect(TEST_DB);
        await ReminderDelivery.collection.createIndex(
            { createdAt: 1 },
            { expireAfterSeconds: 90 * 24 * 60 * 60 }
        );
    });

    afterAll(async () => {
        if (deliveryId) await ReminderDelivery.deleteOne({ _id: deliveryId });
        if (userId) {
            await Timetable.deleteMany({ userId });
            await Setting.deleteOne({ userId });
            await User.deleteOne({ _id: userId });
        }
        await mongoose.disconnect();
    });

    test('sends real account and reminder emails and deduplicates concurrent reminder jobs', async () => {
        const now = new Date();
        now.setHours(10, 0, 0, 0);
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const day = dayNames[now.getDay()];
        const dayKey = day.toLowerCase();
        const slot = {
            startTime: '10:05',
            endTime: '10:55',
            subject: 'Reminder delivery integration test',
            faculty: 'Test Faculty',
            building: 'Test Building',
            roomNo: 'R-101'
        };
        const details = [
            slot.startTime,
            slot.endTime,
            slot.subject,
            slot.faculty,
            slot.building,
            slot.roomNo
        ];

        const user = await User.create({
            name: 'classPulse Reminder Integration',
            rollNumber: `CPR${stamp.slice(-12)}`,
            email: recipientEmail,
            password: await bcrypt.hash('ReminderTest@123', 10),
            year: '3',
            semester: '5',
            department: 'Computer Science'
        });
        userId = user._id;
        await Setting.create({
            userId,
            emailEnabled: true,
            reminderTime: 5,
            activeDays: { [dayKey]: true }
        });
        await Timetable.create({ userId, day, slots: [slot] });
        deliveryId = createReminderDeliveryId(userId, 'class-reminder', now, details);

        const agent = request.agent(app);
        expect((await agent.post('/api/login').send({
            username: recipientEmail,
            password: 'ReminderTest@123'
        })).status).toBe(200);
        const testEmail = await agent.get('/test-email');
        expect(testEmail.status).toBe(200);
        expect(testEmail.body.messageId).toBeTruthy();

        const forgotPassword = await request(app).post('/api/forgot-password').send({
            email: recipientEmail
        });
        expect(forgotPassword.status).toBe(200);
        const resetUser = await User.findById(userId).select('+passwordResetTokenHash +passwordResetExpires');
        expect(resetUser.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
        expect(resetUser.passwordResetExpires.getTime()).toBeGreaterThan(Date.now());

        const results = await Promise.all([runReminderJob(now, userId), runReminderJob(now, userId)]);

        expect(results.reduce((total, result) => total + result.sent, 0)).toBe(1);
        expect(results.reduce((total, result) => total + result.duplicate, 0)).toBe(1);
        expect(await ReminderDelivery.countDocuments({ _id: deliveryId })).toBe(1);
    }, 60_000);
});
