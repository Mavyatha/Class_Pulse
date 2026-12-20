const {
    assertDemoDatabaseUri,
    assertTestDatabaseUri,
    sameMongoTarget
} = require('../services/demoDatabase');
const { sendMockClubEventAnnouncement } = require('../services/mockClubEventEmail');
const { buildDemoData, getSeedConfiguration } = require('../scripts/seed-demo');
const { validateUpload } = require('../services/fileStorage');

describe('demo database safety', () => {
    test('accepts only explicitly named demo databases', () => {
        expect(assertDemoDatabaseUri('mongodb://127.0.0.1:27017/classpulse_demo'))
            .toBe('classpulse_demo');
        expect(assertDemoDatabaseUri('mongodb+srv://cluster.example.net/classpulse_demo'))
            .toBe('classpulse_demo');
        expect(() => assertDemoDatabaseUri('mongodb://127.0.0.1:27017/classroom_notifier'))
            .toThrow(/ending in _demo/);
        expect(() => assertDemoDatabaseUri('mongodb://127.0.0.1:27017'))
            .toThrow(/include a database name/);
    });

    test('detects identical MongoDB targets without comparing credentials', () => {
        expect(sameMongoTarget(
            'mongodb://seed-user:seed-pass@127.0.0.1:27017/classpulse_demo',
            'mongodb://app-user:app-pass@127.0.0.1:27017/classpulse_demo'
        )).toBe(true);
        expect(sameMongoTarget(
            'mongodb://127.0.0.1:27017/classpulse_demo',
            'mongodb://127.0.0.1:27017/classpulse_test'
        )).toBe(false);
    });

    test('requires an isolated test database with test in the name', () => {
        expect(assertTestDatabaseUri(
            'mongodb://127.0.0.1:27017/classpulse_test',
            'mongodb://127.0.0.1:27017/classroom_notifier'
        )).toBe('classpulse_test');
        expect(() => assertTestDatabaseUri(
            undefined,
            'mongodb://127.0.0.1:27017/classroom_notifier'
        )).toThrow(/MONGODB_TEST_URI is required/);
        expect(() => assertTestDatabaseUri(
            'mongodb://127.0.0.1:27017/classpulse_demo',
            'mongodb://127.0.0.1:27017/classroom_notifier'
        )).toThrow(/containing "test"/);
        expect(() => assertTestDatabaseUri(
            'mongodb://127.0.0.1:27017/classroom_notifier',
            'mongodb://127.0.0.1:27017/classroom_notifier'
        )).toThrow(/containing "test"/);
        expect(() => assertTestDatabaseUri(
            'mongodb://127.0.0.1:27017/classpulse_test',
            'mongodb://127.0.0.1:27017/classpulse_test'
        )).toThrow(/configured application database/);
    });

    test('mock email accepts reserved demo addresses and never accepts ordinary addresses', async () => {
        await expect(sendMockClubEventAnnouncement({ to: 'student@classpulse.invalid' }))
            .resolves.toBe('mock-delivery');
        await expect(sendMockClubEventAnnouncement({ to: 'student@example.com' }))
            .rejects.toThrow(/\.invalid/);
    });

    test('seed configuration rejects production and the configured application database', () => {
        const demoEnvironment = {
            NODE_ENV: 'development',
            DEMO_MONGODB_URI: 'mongodb://127.0.0.1:27017/classpulse_demo',
            DEMO_SEED_PASSWORD: 'DemoPass1!',
            MONGODB_URI: 'mongodb://127.0.0.1:27017/classroom_notifier'
        };
        expect(getSeedConfiguration(demoEnvironment).databaseName).toBe('classpulse_demo');
        expect(() => getSeedConfiguration({ ...demoEnvironment, NODE_ENV: 'production' }))
            .toThrow(/disabled when NODE_ENV is production/);
        expect(() => getSeedConfiguration({
            ...demoEnvironment,
            DEMO_SEED_PASSWORD: 'weak'
        })).toThrow(/at least 8 characters/);
        expect(() => getSeedConfiguration({
            ...demoEnvironment,
            DEMO_SEED_PASSWORD: ''
        })).toThrow(/DEMO_SEED_PASSWORD/);
        expect(() => getSeedConfiguration({
            ...demoEnvironment,
            MONGODB_TEST_URI: demoEnvironment.DEMO_MONGODB_URI
        })).toThrow(/separate database from MONGODB_TEST_URI/);
        expect(() => getSeedConfiguration({
            ...demoEnvironment,
            MONGODB_URI: demoEnvironment.DEMO_MONGODB_URI
        })).toThrow(/Refusing to seed the application database/);
        expect(getSeedConfiguration({
            ...demoEnvironment,
            MONGODB_URI: demoEnvironment.DEMO_MONGODB_URI,
            CLASSPULSE_DEMO_MODE: 'true'
        }).databaseName).toBe('classpulse_demo');
    });

    test('demo fixture data has valid relationships, file signatures, and mock-only deliveries', () => {
        const now = new Date('2025-03-15T12:00:00.000Z');
        const demo = buildDemoData('abcdef12', 'hashed-test-password', {}, now);
        const count = (modelName) => demo.records[modelName].length;

        expect(demo.students).toHaveLength(25);
        expect(demo.faculty).toHaveLength(6);
        expect(count('Club')).toBe(5);
        expect(count('Attendance')).toBe(25 * 4 * 12);
        expect(count('Mark')).toBe(25 * 4 * 6);
        expect(count('Fee')).toBe(50);
        expect(count('Assignment')).toBe(36);
        expect(count('Submission')).toBeGreaterThan(100);
        expect(demo.records.Attendance.map((record) => record.status)).toEqual(
            expect.arrayContaining(['present', 'absent', 'excused'])
        );
        expect(demo.records.ClubEvent.map((event) => event.status)).toEqual(
            expect.arrayContaining(['published', 'draft'])
        );
        expect(demo.records.ClubEventEmailDelivery.length).toBeGreaterThan(0);
        expect(demo.records.ClubEventEmailDelivery.every((delivery) =>
            delivery.deliveryMode === 'mock' && delivery.status === 'sent'
        )).toBe(true);
        expect(demo.records.User.every((user) => user.email.endsWith('.invalid'))).toBe(true);
        expect(demo.records.Submission.every((submission) =>
            demo.files.some((file) => String(file.id) === String(submission.fileId))
        )).toBe(true);
        expect(demo.files.every((file) =>
            validateUpload(file.buffer, file.filename, file.metadata.purpose)
        )).toBe(true);
        expect(demo.records.Fee.every((fee) =>
            Math.round(fee.items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100 === fee.totalAmount &&
            fee.paidAmount <= fee.totalAmount
        )).toBe(true);
    });
});
